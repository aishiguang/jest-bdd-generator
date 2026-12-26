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
  // A failing example has the same step texts as a passing one, because no step has the column that differs.
  'samples/exceptions: column that is not in a step (2)': 'failed in Jest, passed in the report',
  // The examples of `test.each()` are not a plain list of objects.
  'samples/exceptions: variable (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: variable (2)': 'passed in Jest, failed in the report',
  'samples/exceptions: variable with a failure (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: as const (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: as const (2)': 'passed in Jest, failed in the report',
  'samples/exceptions: arrays (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: arrays (2)': 'passed in Jest, failed in the report',
  'samples/exceptions: template (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: template (2)': 'passed in Jest, failed in the report',
  'sdk/edgeCases: folders with other files (1)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (2)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (3)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: folders with other files (4)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (1)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (2)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (3)': 'passed in Jest, undefined in the report',
  'sdk/edgeCases: help and unknown options (4)': 'passed in Jest, undefined in the report',
  // Jest fills in the title of the test.
  'samples/exceptions: title with $a (1)': 'none in Jest, failed in the report',
  'samples/exceptions: title with $a (2)': 'none in Jest, failed in the report',
  // The number is not written in the way that Cucumber reads numbers.
  'samples/exceptions: number with an exponent (1)': 'passed in Jest, undefined in the report',
  // The step comment is in a block of code other than `if`.
  'samples/exceptions: step in a loop (1)': 'passed in Jest, undefined in the report',
  'samples/exceptions: step in an else block (1)': 'passed in Jest, undefined in the report',
  'samples/exceptions: step in a try block (1)': 'passed in Jest, undefined in the report',
  // The step has a table or a text block under it in the feature file.
  'samples/exceptions: step with a table (1)': 'passed in Jest, failed in the report',
  'samples/exceptions: step with a text block (1)': 'passed in Jest, failed in the report'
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
function removeCode(source: string): string {
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.startsWith('.')) {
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
  visit(ts.createSourceFile('sample.ts', source, ts.ScriptTarget.ESNext, true));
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
      `module.exports = { transform: { '^.+\\\\.tsx?$': ['ts-jest', { diagnostics: false, isolatedModules: true }] } };\n`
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
        const needsPackage = /__dirname|from '\.\.?\//.test(source);
        write(`tests/${name}/${file}`, needsPackage ? removeCode(source) : source);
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
    return testResults
      .filter(({ name }) => {
        const file = path.relative(testsRoot, name).split(path.sep).join('/');
        return file.startsWith(`${feature}.`) || file.startsWith(`${feature}/`);
      })
      .flatMap(({ assertionResults }) => assertionResults)
      .filter((result) => result.title === title)
      .map(({ status }) => (title.startsWith('unfinished') && status === 'passed' ? 'pending' : status));
  }

  test(
    'all the samples as one big project',
    async () => {
      //@Given the features and tests of the SDK, the demo and the samples in one project
      const packageJson = fs.readFileSync(path.join(SDK_ROOT, 'package.json')).toString();
      write('tests/package.json', packageJson);
      // The tests of the publish workflow need their other files even without the code.
      addSamples('sdk', SDK_ROOT, (file) => !file.includes('/') && file !== 'publish.feature');
      addSamples('demo', path.join(SDK_ROOT, '../demo'), (file) => !file.startsWith('generated'));
      addSamples('samples', path.join(__dirname, 'samples'));

      //@When calling jbgen report, and running the same tests with Jest
      const report = child_process.spawnSync(
        process.execPath,
        [path.join(SDK_ROOT, 'bin/jbgen.js'), 'report'],
        { cwd }
      );
      expect(`${report.stdout}${report.stderr}`).not.toContain('Parse error');
      const jest = require.resolve('jest/bin/jest');
      child_process.spawnSync(process.execPath, [jest, '--json', '--outputFile=results.json'], { cwd });
      const jestReport: JestReport = JSON.parse(fs.readFileSync(path.join(cwd, 'results.json')).toString());

      //@Then every example has the result of Jest in the report
      const exceptions: Record<string, string> = {};
      const results = readReport();
      results.forEach((outcomes, key) => {
        const expected = getJestResults(jestReport, key);
        outcomes.forEach((outcome, i) => {
          const jestOutcome = expected[i] ?? 'none';
          if (outcome !== jestOutcome) {
            exceptions[`${key} (${i + 1})`] = `${jestOutcome} in Jest, ${outcome} in the report`;
          }
        });
      });
      expect(results.size).toBeGreaterThan(100);

      //@And only the known exceptions are different
      expect(exceptions).toEqual(KNOWN_EXCEPTIONS);
    },
    TIMEOUT
  );
});
