import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import * as child_process from 'node:child_process';
import * as ts from 'typescript';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 120000;

/**
 * The scenarios with another result than in Jest, and what the report shows. Remove a scenario from this list when its
 * bug is fixed. Do not add one without telling the maintainers.
 */
const KNOWN_EXCEPTIONS: Record<string, string> = {
  // The examples of `test.each()` are computed, i.e. with `map()`, so their values are not known.
  'sdk/edgeCases: folders with other files (1)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (2)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (3)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (4)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (1)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (2)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (3)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (4)': 'passed in Jest, undefined in the report'
};

type Outcome = 'passed' | 'failed' | 'pending' | 'undefined' | 'ambiguous' | 'none';

/** The messages of Cucumber in the HTML report that this test needs. */
type Message = {
  pickle?: { id: string; uri: string; name: string };
  testCase?: { id: string; pickleId: string };
  testCaseStarted?: { id: string; testCaseId: string };
  testStepFinished?: { testCaseStartedId: string; testStepResult: { status: string } };
};

type JestReport = {
  testResults: { name: string; assertionResults: { title: string; status: Outcome }[] }[];
};

function listFiles(folder: string, pattern: RegExp): string[] {
  return fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => pattern.test(file))
    .sort();
}

/** The name of the function that a statement calls, such as `test` for `test.each([])('title', () => {})`. */
function getCalledFunction(expression: ts.Expression): string {
  return ts.isCallExpression(expression) || ts.isPropertyAccessExpression(expression)
    ? getCalledFunction(expression.expression)
    : expression.getText();
}

/**
 * Keeps the titles, examples and step comments of tests, and replaces the code of each step with an assertion that
 * passes. Tests that take minutes, or need files of their package, are samples in this way.
 */
function removeCode(source: string, fileName: string): string {
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (
        ts.isStringLiteral(node.moduleSpecifier) &&
        /^(\.|jest-bdd-generator\/UI)/.test(node.moduleSpecifier.text)
      ) {
        edits.push({ start: node.getStart(), end: node.end, text: '' });
      }
      return;
    }
    // The copied package.json has the name of the package, but not its build.
    if (ts.isVariableStatement(node) && /= require\('jest-bdd-generator\//.test(node.getText())) {
      if (ts.isSourceFile(node.parent)) {
        edits.push({ start: node.getStart(), end: node.end, text: '' });
      }
      return;
    }
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const name = getCalledFunction(node.expression);
      if (/^(before|after)(Each|All)$/.test(name)) {
        edits.push({ start: node.getStart(), end: node.end, text: '' });
        return;
      }
      const callback = node.expression.arguments.find(ts.isArrowFunction);
      if (name === 'test' && callback) {
        const steps = callback.body.getText().match(/^\s*\/\/@.+$/gm) ?? [];
        const text = steps.map((step) => `${step}\nexpect(1).toBe(1);\n`).join('');
        edits.push({ start: callback.body.getStart(), end: callback.body.end, text: `{\n${text}}` });
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, true));
  return edits.reduceRight(
    (result, { start, end, text }) => result.slice(0, start) + text + result.slice(end),
    source
  );
}

function getOutcome(statuses: string[]): Outcome {
  const outcomes: Outcome[] = ['ambiguous', 'undefined', 'failed', 'pending'];
  return outcomes.find((outcome) => statuses.includes(outcome.toUpperCase())) ?? 'passed';
}

describe('Reports agree with Jest', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'agree-'));
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.tsx?$': ['ts-jest', {
        diagnostics: false, isolatedModules: true, tsconfig: { jsx: 'react', esModuleInterop: true }
      }] } };\n`
    );
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    const fullPath = path.join(cwd, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  function read(file: string) {
    return fs.readFileSync(path.join(cwd, file)).toString();
  }

  /** Copies the features and tests of a package into a folder of the project. */
  function addSamples(name: string, root: string, isSample: (file: string) => boolean = () => true) {
    const features = path.join(root, 'docs/features');
    const tests = path.join(root, 'tests');
    listFiles(features, /\.feature$/)
      .filter(isSample)
      .forEach((file) =>
        write(`docs/features/${name}/${file}`, fs.readFileSync(path.join(features, file)).toString())
      );
    listFiles(tests, /\.test\.tsx?$/)
      .filter(isSample)
      .forEach((file) => {
        const source = fs.readFileSync(path.join(tests, file)).toString();
        const needsPackage = /__dirname|from '\.\.?\/|jest-bdd-generator\/UI/.test(source);
        write(`tests/${name}/${file}`, needsPackage ? removeCode(source, file) : source);
      });
  }

  /** The results of each scenario in the report, in the order of its examples. */
  function readReport(): Map<string, Outcome[]> {
    const [report] = listFiles(path.join(cwd, 'docs/reports'), /\.html$/);
    const html = fs.readFileSync(path.join(cwd, 'docs/reports', report)).toString();
    const start = html.indexOf('CUCUMBER_MESSAGES = ') + 'CUCUMBER_MESSAGES = '.length;
    const code = html.slice(start, html.indexOf('</script>', start)).trim().replace(/;$/, '');
    const messages: Message[] = vm.runInNewContext(code);

    const testCases = new Map<string, string>();
    const statuses = new Map<string, string[]>();
    messages.forEach(({ testCase, testCaseStarted, testStepFinished }) => {
      if (testCase) {
        testCases.set(testCase.pickleId, testCase.id);
      } else if (testCaseStarted) {
        statuses.set(testCaseStarted.testCaseId, []);
        testCases.set(testCaseStarted.id, testCaseStarted.testCaseId);
      } else if (testStepFinished) {
        const id = testCases.get(testStepFinished.testCaseStartedId) ?? '';
        statuses.get(id)?.push(testStepFinished.testStepResult.status);
      }
    });

    const results = new Map<string, Outcome[]>();
    messages.forEach(({ pickle }) => {
      if (pickle) {
        const feature = pickle.uri.split(path.sep).join('/').replace('docs/features/', '');
        const key = `${feature.replace(/\.feature$/, '')}: ${pickle.name}`;
        const outcome = getOutcome(statuses.get(testCases.get(pickle.id) ?? '') ?? ['UNDEFINED']);
        results.set(key, [...(results.get(key) ?? []), outcome]);
      }
    });
    return results;
  }

  /** The results of Jest for a scenario, in the order of its examples. */
  function getJestResults({ testResults }: JestReport, key: string): Outcome[] {
    const [feature, title] = key.split(/: (.*)/s);
    const testsRoot = path.join(fs.realpathSync(cwd), 'tests');
    // Jest fills in the values of `$a`.
    const titles = new RegExp(
      `^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\$a\b/g, '\\S+')}$`
    );
    return testResults
      .filter(({ name }) => {
        const file = path.relative(testsRoot, name).split(path.sep).join('/');
        return file.startsWith(`${feature}.`) || file.startsWith(`${feature}/`);
      })
      .flatMap(({ assertionResults }) => assertionResults)
      .filter((result) => titles.test(result.title))
      .map(({ status }) => (title.startsWith('unfinished') && status === 'passed' ? 'pending' : status));
  }

  /** Joins the features and tests of the SDK, the demo and the samples in one project. */
  function writeBigProject() {
    const packageJson = fs.readFileSync(path.join(SDK_ROOT, 'package.json')).toString();
    write('tests/package.json', packageJson);
    // The tests of the publish workflow need their other files even without the code.
    addSamples('sdk', SDK_ROOT, (file) => /^(UI\/)?[^/]+$/.test(file) && file !== 'publish.feature');
    addSamples('demo', path.join(SDK_ROOT, '../demo'), (file) => !file.startsWith('generated'));
    addSamples('samples', path.join(__dirname, 'samples'));
  }

  /** The scenarios with another result in the report than in Jest. */
  function getExceptions(): Record<string, string> {
    const report = run('report');
    expect(report.output).not.toContain('Parse error');
    const jest = require.resolve('jest/bin/jest');
    child_process.spawnSync(process.execPath, [jest, '--json', '--outputFile=results.json'], { cwd });
    const jestReport: JestReport = JSON.parse(read('results.json'));

    const exceptions: Record<string, string> = {};
    const results = readReport();
    expect(results.size).toBeGreaterThan(100);
    results.forEach((outcomes, key) => {
      const expected = getJestResults(jestReport, key);
      outcomes.forEach((outcome, i) => {
        const jestOutcome = expected[i] ?? 'none';
        if (outcome !== jestOutcome) {
          exceptions[`${key} (${i + 1})`] = `${jestOutcome} in Jest, ${outcome} in the report`;
        }
      });
    });
    return exceptions;
  }

  test(
    'all the samples as one big project',
    async () => {
      //@Given the features and tests of the SDK, the demo and the samples in one project
      writeBigProject();

      //@When calling jbgen report, and running the same tests with Jest
      const exceptions = getExceptions();

      //@Then every example has the result of Jest in the report
      //@And only the known exceptions are different
      expect(exceptions).toEqual(KNOWN_EXCEPTIONS);
    },
    TIMEOUT
  );

  test(
    'the big project after jbgen testfile',
    async () => {
      //@Given the features and tests of the SDK, the demo and the samples in one project
      writeBigProject();
      const readTests = () => {
        const files = listFiles(path.join(cwd, 'tests'), /\.test\.tsx?$/);
        return Object.fromEntries(files.map((file) => [file, read(`tests/${file}`)]));
      };
      const getTitles = (source: string) => {
        const titles: string[] = [];
        const visit = (node: ts.Node): void => {
          if (ts.isCallExpression(node) && /^(describe|test|it)$/.test(getCalledFunction(node))) {
            titles.push(...node.arguments.filter(ts.isStringLiteralLike).map(({ text }) => text));
          }
          ts.forEachChild(node, visit);
        };
        visit(ts.createSourceFile('sample.tsx', source, ts.ScriptTarget.ESNext, true));
        return titles;
      };
      const original = readTests();

      //@When calling jbgen testfile for all of them, and replacing the tests by its output
      const args = [
        'testfile',
        'pathGherkinInput=./docs/features',
        'pathTestsInput=./tests',
        'pathOutput=./tests'
      ];
      expect(run(...args).output).not.toContain('Error');
      const first = readTests();

      //@Then no test is lost
      Object.entries(original).forEach(([file, source]) => {
        const titles = getTitles(first[file]);
        expect([file, getTitles(source).filter((title) => !titles.includes(title))]).toEqual([file, []]);
      });

      //@And calling it again changes nothing
      run(...args);
      expect(readTests()).toEqual(first);

      //@And every example still has the result of Jest in the report
      // The computed examples are replaced by the ones of the feature files, so there are no exceptions.
      expect(getExceptions()).toEqual({});
    },
    TIMEOUT
  );

  const OUTLINE = getOutline('add', ['1', '20']);
  const STEP = `{
    //@Given a number <a>
    expect(a).toBeLessThan(9);
  }`;

  function getOutline(title: string, rows: string[], header = 'a') {
    const table = [header, ...rows].map((row) => `| ${row} |`).join('\n');
    return `Scenario Outline: ${title}\n  Given a number <a>\n\nExamples:\n${table}\n`;
  }

  /** The feature and the tests of each style. The example 1 passes, and 20 fails. */
  const STYLES: Record<string, { feature?: string; tests: string }> = {
    'a column that no step has': {
      feature: getOutline('add', ['1 | 1', '1 | 20'], 'a | b'),
      tests: `test.each([{ a: 1, b: 1 }, { a: 1, b: 20 }])('add', ({ a, b }) => {
        //@Given a number <a>
        expect(a * b).toBeLessThan(9);
      });`
    },
    'examples in a variable': {
      tests: `const rows = [{ a: 1 }, { a: 20 }]; test.each(rows)('add', ({ a }) => ${STEP});`
    },
    'examples with as const': {
      tests: `test.each([{ a: 1 }, { a: 20 }] as const)('add', ({ a }) => ${STEP});`
    },
    'examples in arrays': { tests: `test.each([[1, 'x'], [20, 'y']])('add', (a, b) => ${STEP});` },
    'examples without names': { tests: `test.each([1, 20])('add', (a) => ${STEP});` },
    'a template table of examples': {
      tests: 'test.each`\n a | b\n ${1} | ${2}\n ${20} | ${3}\n`(' + `'add', ({ a }) => ${STEP});`
    },
    'numbers with an exponent': {
      feature: getOutline('add', ['1e0', '2e1']),
      tests: `test.each([{ a: 1e0 }, { a: 2e1 }])('add', ({ a }) => ${STEP});`
    },
    'a title with $a': {
      feature: getOutline('add $a', ['1', '20']),
      tests: `test.each([{ a: 1 }, { a: 20 }])('add $a', ({ a }) => ${STEP});
      test.each([{ a: 1 }])('add $a more', ({ a }) => { expect(a).toBe(2); });`
    },
    'a title with $a, and <a> in the feature': {
      feature: getOutline('add <a>', ['1', '20']),
      tests: `test.each([{ a: 1 }, { a: 20 }])('add $a', ({ a }) => ${STEP});`
    },
    'a title with %s': {
      feature: getOutline('add %s', ['1', '20']),
      tests: `test.each([[1], [20]])('add %s', (a) => ${STEP});`
    },
    'a title with <a> in both': {
      feature: getOutline('add <a>', ['1', '20']),
      tests: `test.each([{ a: 1 }, { a: 20 }])('add <a>', ({ a }) => ${STEP});`
    }
  };

  function writeProject(feature: string, tests: string) {
    write('docs/features/math.feature', `Feature: math\n\n${feature}`);
    write(
      'tests/math.test.ts',
      `import { describe, test, expect } from '@jest/globals';\n\ndescribe('math', () => {\n  ${tests}\n});\n`
    );
  }

  function run(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, 'bin/jbgen.js'), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  test.each([
    { style: 'a column that no step has' },
    { style: 'examples in a variable' },
    { style: 'examples with as const' },
    { style: 'examples in arrays' },
    { style: 'examples without names' },
    { style: 'a template table of examples' },
    { style: 'numbers with an exponent' },
    { style: 'a title with $a' },
    { style: 'a title with $a, and <a> in the feature' },
    { style: 'a title with %s' },
    { style: 'a title with <a> in both' }
  ])(
    'each example has its own result',
    async ({ style }) => {
      //@Given tests with <style>, where only the last example fails
      const { feature = OUTLINE, tests } = STYLES[style];
      writeProject(feature, tests);

      //@When calling jbgen report
      const { output } = run('report');

      //@Then the first example is reported as passed and the last one as failed
      expect(output).toContain('2 scenarios (1 failed, 1 passed)');
      expect([...readReport().values()].flat()).toEqual(['passed', 'failed']);
    },
    TIMEOUT
  );

  test.each([
    {
      style: 'a failing column that the feature lacks',
      feature: getOutline('add', ['1']),
      tests: STYLES['a column that no step has'].tests
    },
    {
      style: 'a feature without examples',
      feature: 'Scenario: add\n  Given some numbers\n',
      tests: `test.each([{ a: 1 }, { a: 20 }])('add', ({ a }) => {
        //@Given some numbers
        expect(a).toBeLessThan(9);
      });`
    },
    {
      style: 'rows that are added later',
      feature: getOutline('add', ['1']),
      tests: `const rows = [{ a: 1 }]; rows.unshift({ a: 1 }, { a: 20 }); test.each(rows)('add', ({ a }) => ${STEP});`
    }
  ])(
    'examples that cannot be told apart',
    async ({ feature, tests }) => {
      //@Given tests with <style>, where one of the examples fails
      writeProject(feature, tests);

      //@When calling jbgen report
      const { output } = run('report');

      //@Then the scenario is reported as failed
      expect(output).toContain('1 scenario (1 failed)');
    },
    TIMEOUT
  );

  test.each([
    { style: 'examples in a variable' },
    { style: 'examples in arrays' },
    { style: 'a template table of examples' },
    { style: 'a title with $a' }
  ])(
    'an example that the tests do not have',
    async ({ style }) => {
      //@Given tests with <style>, and an example in the feature that they do not have
      const { feature = OUTLINE, tests } = STYLES[style];
      writeProject(feature.replace('| 20 |', '| 2 |'), tests.replace(/20/g, '3'));

      //@When calling jbgen report
      const { status } = run('report');

      //@Then the example is not reported as passed
      expect([...readReport().values()].flat()).toEqual(['passed', 'failed']);
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { block: 'a for loop', code: '//@Given a number\nlet a = 1;\nfor (const b of [1]) { STEP }' },
    { block: 'a while loop', code: '//@Given a number\nlet a = 1;\nwhile (a < 2) { STEP }' },
    { block: 'an else block', code: '//@Given a number\nlet a = 1;\nif (a > 1) { a = 5; } else { STEP }' },
    {
      block: 'an else if block',
      code: '//@Given a number\nlet a = 1;\nif (a > 1) { a = 5; } else if (a === 1) { STEP }'
    },
    { block: 'a try block', code: '//@Given a number\nlet a = 1;\ntry { STEP } finally { a = 5; }' },
    { block: 'a finally block', code: '//@Given a number\nlet a = 1;\ntry { a = 1; } finally { STEP }' },
    { block: 'a try block with all steps', code: 'try { //@Given a number\nlet a = 1;\nSTEP } finally { }' }
  ])(
    'step in a block of code',
    async ({ code }) => {
      //@Given a test that has its last step in <block>
      const steps = code
        .replace('STEP', '\n//@Then it is one\na++;\nexpect(a).toBe(2);\n')
        .replace('{ //', '{\n//');
      writeProject(
        'Scenario: add\n  Given a number\n  Then it is one\n',
        `test('add', async () => {\n${steps}\n});`
      );
      const source = read('tests/math.test.ts');

      //@When calling jbgen report and jbgen testfile
      const { output } = run('report');
      expect(
        run('testfile', 'pathGherkinInput=./docs/features/math.feature', 'pathOutput=./out.ts').status
      ).toBe(0);

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');

      //@And the generated tests are the same and still pass
      const withoutFormat = (text: string) => text.replace(/["'\s]/g, '');
      expect(withoutFormat(read('out.ts'))).toBe(withoutFormat(source));
      write('tests/math.test.ts', read('out.ts'));
      expect(run('report').output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test(
    'steps with a table or a text block',
    async () => {
      //@Given a feature with the same step with a table, with a text block and with nothing under it
      const scenarios = { table: '    | a | b |\n', text: '    """\n    text\n    """\n', nothing: '' };
      writeProject(
        Object.entries(scenarios)
          .map(([name, content]) => `Scenario: ${name}\n  Given a thing\n${content}  Then it works\n`)
          .join('\n'),
        Object.keys(scenarios)
          .map(
            (name) =>
              `test('${name}', () => {\n//@Given a thing\nexpect(1).toBe(1);\n//@Then it works\nexpect(1).toBe(1);\n});`
          )
          .join('\n')
      );

      //@When calling jbgen report
      const { output } = run('report');

      //@Then all the scenarios are reported as passed
      expect(output).toContain('3 scenarios (3 passed)');
    },
    TIMEOUT
  );

  test.each([
    { style: 'examples in a variable' },
    { style: 'examples in arrays' },
    { style: 'a template table of examples' },
    { style: 'a title with $a' }
  ])(
    'feature files from other styles of examples',
    async ({ style }) => {
      //@Given tests with <style>
      writeProject('', STYLES[style].tests.split('\n      test.each')[0]);
      fs.rmSync(path.join(cwd, 'docs'), { recursive: true });

      //@When calling jbgen doc, and then jbgen report with its feature file
      const doc = run(
        'doc',
        'pathTestsInput=./tests/math.test.ts',
        'pathOutput=./docs/features/math.feature'
      );
      expect(doc.status).toBe(0);
      run('report');

      //@Then the feature file has the examples
      expect(read('docs/features/math.feature')).toMatch(/Examples:\n\| +a .*\n\| +1 .*\n\| +20 /);

      //@And each example has its own result
      expect([...readReport().values()].flat()).toEqual(['passed', 'failed']);
    },
    TIMEOUT
  );
});
