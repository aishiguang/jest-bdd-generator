import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';
import * as ts from 'typescript';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 120000;

interface IScenario {
  name: string;
  /** The text at the end of its steps. */
  steps?: string;
  passes?: boolean;
}

function getFeature(scenarios: IScenario[]) {
  return `Feature: demo\n${scenarios
    .map(
      ({ name, steps = '' }) => `
Scenario: ${name}
  Given a number${steps}
  Then it is right${steps}
`
    )
    .join('')}`;
}

function getTests(scenarios: IScenario[], isReact: boolean = false) {
  return `import { describe, test, expect } from '@jest/globals';
${isReact ? 'const React = { createElement: (type: string) => type };\n' : ''}
describe('demo', () => {${scenarios
    .map(
      ({ name, steps = '', passes = true }) => `
  test('${name}', async () => {
    //@Given a number${steps}
    const a = ${isReact ? '(<b>1</b>) as unknown' : `'b' as string`};

    //@Then it is right${steps}
    expect(a).toBe('${passes ? 'b' : 'c'}');
  });
`
    )
    .join('')}});
`;
}

function splitList(text: string) {
  return text.split(', ');
}

/** The last part of a name, i.e. `round` for `math/round.test.ts` and `math.round.feature`. */
function getLastPart(file: string) {
  return (
    file
      .replace(/(\.test\.tsx?|\.feature)$/, '')
      .split(/[/.]/)
      .pop() ?? ''
  );
}

describe('path rules for features and tests', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'paths-'));
    write('package.json', '{}');
    // Each test file that runs in Jest leaves its name in ran.txt.
    write(
      'setup.js',
      `require('fs').appendFileSync(${JSON.stringify(path.join(cwd, 'ran.txt'))}, expect.getState().testPath + '\\n');`
    );
    write(
      'jest.config.js',
      `module.exports = {
  setupFilesAfterEnv: ['./setup.js'],
  transform: { '^.+\\\\.tsx?$': ['ts-jest', { diagnostics: false, tsconfig: { jsx: 'react' } }] }
};`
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

  function writeFeature(file: string, ...scenarios: IScenario[]) {
    write(`docs/features/${file}`, getFeature(scenarios));
  }

  function writeTests(file: string, ...scenarios: IScenario[]) {
    write(`tests/${file}`, getTests(scenarios, file.endsWith('.tsx')));
  }

  function read(file: string) {
    return fs.readFileSync(path.join(cwd, file)).toString();
  }

  /** All the files of a folder and its subfolders. */
  function list(folder: string): string[] {
    return fs
      .readdirSync(path.join(cwd, folder), { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? list(`${folder}/${entry.name}`).map((file) => `${entry.name}/${file}`)
          : [entry.name]
      )
      .sort();
  }

  function getFilesInJest() {
    const files = fs.existsSync(path.join(cwd, 'ran.txt')) ? read('ran.txt').trim().split('\n') : [];
    return [...new Set(files.map((file) => path.relative(path.join(cwd, 'tests'), file)))].sort();
  }

  function run(command: string, ...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, `bin/${command}.js`), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  function expectValid(file: string) {
    const { diagnostics } = ts.transpileModule(read(file), { fileName: file, reportDiagnostics: true });
    expect(diagnostics?.map(({ messageText }) => messageText)).toEqual([]);
  }

  test.each([
    { files: 'math.test.ts' },
    { files: 'math.test.tsx' },
    { files: 'math.round.test.ts, math.floor.test.tsx' },
    { files: 'math/round.test.ts, math/deep/floor.test.ts' },
    { files: 'math.test.ts, math/round.test.ts' },
    { files: 'math.test.ts, math.round.test.ts, math/floor.test.tsx' }
  ])(
    'one feature with one or several tests files',
    async ({ files }) => {
      const names = splitList(files);

      //@Given the feature file docs/features/math.feature
      writeFeature('math.feature', ...names.map((name) => ({ name: getLastPart(name) })));

      //@Given a tests folder with <files>, which have one scenario each
      names.forEach((name) => writeTests(name, { name: getLastPart(name) }));

      //@When calling gen-report with the feature file
      const { status, output } = run('gen-report', 'pathFeatureInput=./docs/features/math.feature');

      //@Then the scenarios of all these files are reported as passed
      expect(output).toMatch(new RegExp(`${names.length} scenarios? \\(${names.length} passed\\)`));
      expect(getFilesInJest()).toEqual([...names].sort());
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { features: 'math.round.feature, math.floor.feature' },
    { features: 'math/round.feature, math/floor.feature' }
  ])(
    'several features with one tests file',
    async ({ features }) => {
      //@Given the feature files <features>, and no math.feature
      splitList(features).forEach((file) => writeFeature(file, { name: getLastPart(file) }));

      //@Given one tests file tests/math.test.ts with all of their scenarios
      writeTests('math.test.ts', { name: 'round' }, { name: 'floor' });

      //@When calling gen-report with the folder docs/features
      const { status, output } = run('gen-report', 'pathFeatureInput=./docs/features');

      //@Then every scenario is reported as passed
      expect(output).toContain('2 scenarios (2 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { feature: 'math/round.feature', tests: 'math/round.test.ts' },
    { feature: 'math/round.feature', tests: 'math.round.test.ts' },
    { feature: 'math.round.feature', tests: 'math/round.test.ts' },
    { feature: 'math/deep/round.feature', tests: 'math/deep/round.test.ts' }
  ])(
    'features and tests in the same tree',
    async ({ feature, tests }) => {
      //@Given the feature file docs/features/<feature>
      writeFeature(feature, { name: 'round' });

      //@Given the tests file tests/<tests>
      writeTests(tests, { name: 'round' });

      //@When calling gen-report with the feature file
      const { output } = run('gen-report', `pathFeatureInput=./docs/features/${feature}`);

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test.each([
    { feature: 'log.feature', tests: 'log.error.test.ts', used: true },
    { feature: 'log.feature', tests: 'log/error.test.ts', used: true },
    { feature: 'log.feature', tests: 'login.test.ts', used: false },
    { feature: 'log.feature', tests: 'login/form.test.ts', used: false },
    { feature: 'log.feature', tests: 'log-error.test.ts', used: false },
    { feature: 'log.feature', tests: 'log_in.test.ts', used: false },
    { feature: 'log.feature', tests: 'logError.test.ts', used: false },
    { feature: 'log.feature', tests: 'blog.test.ts', used: false },
    { feature: 'log.feature', tests: 'error.log.test.ts', used: false },
    { feature: '数学.feature', tests: '数学.round.test.ts', used: true },
    { feature: '数学.feature', tests: '数学题.test.ts', used: false },
    { feature: '[id].feature', tests: '[id].test.tsx', used: true }
  ])(
    'only a dot or a folder ends a part of a name',
    async ({ feature, tests, used }) => {
      //@Given only the feature file <feature> and the tests file <tests>
      writeFeature(feature, { name: 'one' });
      writeTests(tests, { name: 'one' });

      //@When calling gen-report with the feature file
      const { output } = run('gen-report', `pathFeatureInput=./docs/features/${feature}`);

      //@Then the tests file is used: <used>
      expect(output).toContain(used ? '1 scenario (1 passed)' : '1 scenario (1 undefined)');
      expect(getFilesInJest()).toEqual(used ? [tests] : []);
    },
    TIMEOUT
  );

  test.each([
    {
      features: 'user.feature, user.login.feature',
      tests: 'user.login.test.ts',
      owner: 'user.login.feature'
    },
    {
      features: 'user.feature, user.login.feature',
      tests: 'user/login/ok.test.ts',
      owner: 'user.login.feature'
    },
    { features: 'user.feature, user.login.feature', tests: 'user.test.ts', owner: 'user.feature' },
    {
      features: 'math.feature, math/round.feature',
      tests: 'math.round.test.ts',
      owner: 'math/round.feature'
    },
    { features: 'math.feature, math/round.feature', tests: 'math/floor.test.ts', owner: 'math.feature' }
  ])(
    'the closest feature name gets the tests file',
    async ({ features, tests, owner }) => {
      //@Given the feature files <features>, which have the same scenario
      splitList(features).forEach((file) => writeFeature(file, { name: 'one' }));

      //@Given the tests file <tests> with this scenario
      writeTests(tests, { name: 'one' });

      //@When calling gen-report with each of the feature files
      const passed = splitList(features).filter((file) =>
        run('gen-report', `pathFeatureInput=./docs/features/${file}`).output.includes('1 scenario (1 passed)')
      );

      //@Then the scenario is only reported as passed for <owner>
      expect(passed).toEqual([owner]);
    },
    TIMEOUT
  );

  test.each([
    { path: 'docs/features', scenarios: 'round, floor' },
    { path: 'docs/features/math/round.feature', scenarios: 'round' }
  ])(
    'a feature with only a summary does not take the tests of the features below it',
    async ({ path: pathFeatureInput, scenarios }) => {
      const count = splitList(scenarios).length;

      //@Given the feature files math/round.feature and math/floor.feature
      writeFeature('math/round.feature', { name: 'round' });
      writeFeature('math/floor.feature', { name: 'floor' });

      //@And one tests file tests/math.test.ts with all of their scenarios
      writeTests('math.test.ts', { name: 'round' }, { name: 'floor' });

      //@When adding a math.feature that has a summary and no scenarios
      write('docs/features/math.feature', 'Feature: math\n\n  Rounding and arithmetic rules.\n');

      //@And calling gen-report with <path>
      const { status, output } = run('gen-report', `pathFeatureInput=./${pathFeatureInput}`);

      //@Then <scenarios> are still reported as passed
      expect(output).toMatch(new RegExp(`${count} scenarios? \\(${count} passed\\)`));
      expect(status).toBe(0);

      //@And there is no warning that math.feature has no tests
      expect(output).not.toContain('has no tests');
    },
    TIMEOUT
  );

  test(
    'the closest name also counts when several files have the scenario',
    async () => {
      //@Given the tests files math.test.ts and math.round.test.ts, which have the same scenario name
      writeFeature('math.feature', { name: 'one' });
      writeTests('math.test.ts', { name: 'one' });

      //@Given the scenario fails only in math.round.test.ts
      writeTests('math.round.test.ts', { name: 'one', passes: false });

      //@When calling gen-report with math.feature
      const { output } = run('gen-report', 'pathFeatureInput=./docs/features/math.feature');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test.each([
    {
      feature: 'docs/features/math.feature',
      tests: 'tests/unit/math.test.ts',
      args: 'pathFeatureInput=docs/features/math.feature pathTestsInput=tests/unit'
    },
    {
      feature: 'docs/features/unit/math.feature',
      tests: 'tests/math.test.ts',
      args: 'pathFeatureInput=docs/features/unit/math.feature'
    },
    {
      feature: 'docs/features/unit/math.feature',
      tests: 'tests/math.test.ts',
      args: 'pathFeatureInput=docs/features/unit'
    },
    {
      feature: 'specs/math/round.feature',
      tests: 'checks/math.round.test.ts',
      args: 'pathFeatureInput=specs pathTestsInput=checks'
    }
  ])(
    'the tree can start at the given folder',
    async ({ feature, tests, args }) => {
      //@Given the feature file <feature> and the tests file <tests>
      write(feature, getFeature([{ name: 'one' }]));
      write(tests, getTests([{ name: 'one' }]));

      //@When calling gen-report with <args>
      const { output } = run('gen-report', ...args.split(' '));

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test.each([
    { paths: 'both folders', result: 'passed' },
    { paths: 'the feature file and tests file', result: 'passed' },
    { paths: 'only the feature file', result: 'undefined' }
  ])(
    'tests file that matches no feature',
    async ({ paths, result }) => {
      //@Given the feature file math.feature and the tests file rounding.test.ts with its scenario
      writeFeature('math.feature', { name: 'round' });
      writeTests('rounding.test.ts', { name: 'round' });

      //@When calling gen-report with <paths>
      const args = {
        'both folders': ['pathFeatureInput=./docs/features', 'pathTestsInput=./tests'],
        'the feature file and tests file': [
          'pathFeatureInput=./docs/features/math.feature',
          'pathTestsInput=./tests/rounding.test.ts'
        ]
      }[paths] ?? ['pathFeatureInput=./docs/features/math.feature'];
      const { output } = run('gen-report', ...args);

      //@Then the scenario is reported as <result>
      expect(output).toContain(`1 scenario (1 ${result})`);
    },
    TIMEOUT
  );

  test.each([
    {
      path: 'docs/features',
      features: 'round, floor, trim',
      report: 'docs/reports/tests-report.html'
    },
    {
      path: 'docs/features/math',
      features: 'round, floor',
      report: 'docs/reports/math/tests-report.html'
    },
    {
      path: 'docs/features/math/round.feature',
      features: 'round',
      report: 'docs/reports/math/round-report.html'
    }
  ])(
    'run a part of the tree',
    async ({ path: input, features, report }) => {
      //@Given the feature files math/round.feature, math/floor.feature and text/trim.feature
      const names = ['math/round', 'math/floor', 'text/trim'];
      names.forEach((name) => writeFeature(`${name}.feature`, { name: getLastPart(name) }));

      //@Given a tests file for each of them in the same tree
      names.forEach((name) => writeTests(`${name}.test.ts`, { name: getLastPart(name) }));

      //@When calling gen-report with <path> and without pathTestsInput
      const { status, output } = run('gen-report', `pathFeatureInput=${input}`);
      expect(status).toBe(0);

      //@Then only <features> are reported
      const expected = splitList(features);
      expect(output).toMatch(new RegExp(`\\(${expected.length} passed\\)\\n`));
      const html = read(report);
      const reported = names.map(getLastPart).filter((name) => html.includes(`/${name}.feature`));
      expect(reported.sort()).toEqual(expected.sort());

      //@Then only their tests files run in Jest
      expect(getFilesInJest().map(getLastPart).sort()).toEqual(expected);

      //@Then the report is <report>
      expect(list('docs/reports').map((file) => `docs/reports/${file}`)).toEqual([report]);
    },
    TIMEOUT
  );

  test(
    'many tests files run in one Jest',
    async () => {
      //@Given 20 features with a tests file each, where one test fails and one file cannot run
      write('start.js', `module.exports = () => require('fs').appendFileSync('starts.txt', 'x');`);
      write('jest.config.js', read('jest.config.js').replace('{', `{ globalSetup: './start.js',`));
      for (let i = 1; i <= 20; i++) {
        writeFeature(`group${i % 4}/f${i}.feature`, { name: `s${i}` });
        writeTests(`group${i % 4}/f${i}.test.ts`, { name: `s${i}`, passes: i !== 7 });
      }
      write('tests/group1/f9.test.ts', `throw new Error('broken file');\n${getTests([{ name: 's9' }])}`);

      //@When calling gen-report with the folder docs/features
      const { output } = run('gen-report', 'pathFeatureInput=./docs/features');

      //@Then Jest is started only once
      expect(read('starts.txt')).toBe('x');

      //@Then 18 scenarios are reported as passed and 2 as failed
      expect(output).toContain('20 scenarios (2 failed, 18 passed)');
      expect(output).toContain('broken file');
    },
    TIMEOUT
  );

  test.each([
    { command: 'gen-report', other: 'math/helpers.ts' },
    { command: 'gen-report', other: 'math/README.md' },
    { command: 'gen-report', other: '.cache/round.test.ts' },
    { command: 'gen-report', other: 'node_modules/lib/round.test.ts' },
    { command: 'gen-doc', other: 'math/helpers.ts' },
    { command: 'gen-comments', other: 'node_modules/lib/round.test.ts' }
  ])(
    'files that are not used',
    async ({ command, other }) => {
      //@Given a tests folder with math/round.test.ts and <other>
      writeFeature('math/round.feature', { name: 'round' });
      writeTests('math/round.test.ts', { name: 'round' });
      writeTests(other, { name: 'round', passes: false });

      //@When calling <command> with the tests folder
      const { status, output } = run(command, 'pathTestsInput=./tests', 'pathOutput=./out/');

      //@Then only math/round.test.ts is used
      expect(status).toBe(0);
      if (command === 'gen-report') {
        expect(output).toContain('1 scenario (1 passed)');
        expect(getFilesInJest()).toEqual(['math/round.test.ts']);
      } else {
        expect(list('out')).toEqual([command === 'gen-doc' ? 'math/round.feature' : 'math/round.test.ts']);
      }
    },
    TIMEOUT
  );

  test.each([
    {
      command: 'gen-test',
      input: 'a docs/features',
      first: 'math/round.test.ts',
      second: 'text/round.test.ts'
    },
    {
      command: 'gen-doc',
      input: 'a tests folder',
      first: 'math/round.feature',
      second: 'text/round.feature'
    },
    {
      command: 'gen-comments',
      input: 'a tests folder',
      first: 'math/round.test.ts',
      second: 'text/round.test.ts'
    }
  ])(
    'a folder keeps its tree in the output',
    async ({ command, input, first, second }) => {
      //@Given <input> with math/round and text/round
      const isTests = input === 'a tests folder';
      ['math/round', 'text/round'].forEach((name) =>
        isTests
          ? writeTests(`${name}.test.ts`, { name: 'round' })
          : writeFeature(`${name}.feature`, { name: 'round' })
      );

      //@When calling <command> with the folder and an empty output folder
      fs.mkdirSync(path.join(cwd, 'out'));
      const { status } = run(
        command,
        isTests ? 'pathTestsInput=./tests' : 'pathGherkinInput=./docs/features',
        'pathOutput=./out'
      );
      expect(status).toBe(0);

      //@Then the output folder has <first> and <second>
      expect(list('out')).toEqual([first, second]);
    },
    TIMEOUT
  );

  test.each([
    { command: 'jbgen testfile', file: 'button.test.tsx' },
    { command: 'jbgen comments', file: 'button.test.tsx' }
  ])(
    'React tests keep their ending',
    async ({ command, file }) => {
      //@Given the tests file tests/button.test.tsx with JSX and the feature file button.feature
      writeFeature('button.feature', { name: 'click' }, { name: 'press' });
      writeTests('button.test.tsx', { name: 'click' });

      //@When calling <command> with an output folder
      const { status, output } = run(
        'jbgen',
        command.split(' ')[1],
        command === 'jbgen testfile'
          ? 'pathGherkinInput=./docs/features/button.feature'
          : 'pathTestsInput=./tests/button.test.tsx',
        'pathOutput=./out/'
      );
      expect(output).not.toContain('Warning');
      expect(status).toBe(0);

      //@Then the output is <file> in that folder
      expect(list('out')).toEqual([file]);

      //@Then its JSX is still valid
      expect(read(`out/${file}`)).toMatch(/const a = \(?<b>1<\/b>/);
      expectValid(`out/${file}`);
    },
    TIMEOUT
  );

  test(
    'gen-test reuses the steps of all the tests files',
    async () => {
      //@Given the feature file math.feature with the scenarios round, floor and ceil
      write(
        'docs/features/math.feature',
        `${getFeature([
          { name: 'round', steps: ' to round' },
          { name: 'floor', steps: ' to floor' }
        ])}
Scenario: ceil
  Given a number to round
  Then it is right to floor
`
      );

      //@Given tests/math.test.ts with round, and tests/math/floor.test.ts with floor
      writeTests('math.test.ts', { name: 'round', steps: ' to round' });
      writeTests('math/floor.test.ts', { name: 'floor', steps: ' to floor' });
      const before = ['math.test.ts', 'math/floor.test.ts'].map((file) => read(`tests/${file}`));

      //@When calling gen-test with the feature file
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');
      expect(status).toBe(0);

      //@Then the output is the content of math.test.ts with ceil added
      expect(output).toMatch(/test\("round"[\s\S]+test\("ceil \(docs\/features\/math\.feature:\d+\)"/);
      expect(output).toContain('//@Given a number to round');

      //@Then ceil reuses the steps of both files
      expect(output).toContain('FROM: (Scenario)round');
      expect(output).toContain('FROM: (Scenario)floor');

      //@Then floor is not generated again
      expect(output).not.toContain('test("floor');

      //@Then no existing file is changed
      expect(list('tests')).toEqual(['math.test.ts', 'math/floor.test.ts']);
      expect(['math.test.ts', 'math/floor.test.ts'].map((file) => read(`tests/${file}`))).toEqual(before);
    },
    TIMEOUT
  );

  test(
    'gen-test when only a folder of tests exists',
    async () => {
      //@Given the feature file math.feature with the scenarios round and ceil
      writeFeature('math.feature', { name: 'round' }, { name: 'ceil' });

      //@Given tests/math/round.test.ts with round, and no tests/math.test.ts
      writeTests('math/round.test.ts', { name: 'round' });

      //@When calling gen-test with the feature file
      run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then tests/math.test.ts is created with only ceil
      expect(read('tests/math.test.ts')).toContain('test("ceil (docs/features/math.feature:');
      expect(read('tests/math.test.ts')).not.toContain('test("round');
      expectValid('tests/math.test.ts');

      //@When calling gen-test with a feature file that has only round
      fs.rmSync(path.join(cwd, 'tests/math.test.ts'));
      writeFeature('math.feature', { name: 'round' });
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then no file is created
      expect(list('tests')).toEqual(['math/round.test.ts']);

      //@Then a short message says that every scenario has a test
      expect(output).toMatch(/every scenario .*math\.feature has a test/i);
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { files: 'math.unit.test.ts' },
    { files: 'math.test.ts, math/floor.test.ts' },
    { files: 'math/round.test.ts, math/floor.test.ts' }
  ])(
    'gen-test notices new steps in the other tests files',
    async ({ files }) => {
      //@Given a feature with the scenarios round and floor, where a step of floor is renamed
      writeFeature('math.feature', { name: 'round' }, { name: 'floor' });
      const feature = read('docs/features/math.feature');
      const index = feature.lastIndexOf('it is right');
      write('docs/features/math.feature', `${feature.slice(0, index)}it is renamed\n`);

      //@Given <files> that have the tests with the old step
      const names = splitList(files);
      const file = names[names.length - 1];
      if (names.length === 1) {
        writeTests(file, { name: 'round' }, { name: 'floor' });
      } else {
        writeTests(names[0], { name: 'round' });
        writeTests(file, { name: 'floor' });
      }

      //@When calling gen-test with the feature file
      const { status, output } = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');
      expect(status).toBe(0);

      //@Then a warning has the tests file, the test and the new step, and how to add it
      expect(output.match(/^Warning: .*$/gm)).toEqual([
        `Warning: the test "floor" in tests/${file} does not have the step "Then it is renamed". ` +
          `To add it, use pathTestsInput=tests/${file}`
      ]);

      //@And no tests are generated for floor
      expect(output).not.toContain('test("floor');

      //@When calling gen-test with that tests file as pathTestsInput
      const updated = run(
        'jbgen',
        'testfile',
        'pathGherkinInput=./docs/features/math.feature',
        `pathTestsInput=tests/${file}`
      );

      //@Then the output has the new step, and there is no warning
      expect(updated.output).toContain('//@Then it is renamed');
      expect(updated.output).not.toContain('Warning');

      //@And round is not generated again
      expect(updated.output.split(/test\(["']round["']/).length - 1).toBe(names.length === 1 ? 1 : 0);
    },
    TIMEOUT
  );

  test(
    'gen-test has no warning when the tests files have all the steps',
    async () => {
      //@Given a feature and a series of tests files that have all of its steps, also as assertions or in several files
      writeFeature('math.feature', { name: 'round' }, { name: 'floor' });
      const feature = read('docs/features/math.feature');
      write('docs/features/math.feature', `${feature}  And expect(a).toBe('b');\n  And another step\n`);
      writeTests('math.unit.test.ts', { name: 'round' }, { name: 'floor' });
      write(
        'tests/math/more.test.ts',
        getTests([{ name: 'floor' }]).replace('//@Then it is right', '//@Then another step')
      );

      //@When calling gen-test with the feature file
      const { output } = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');

      //@Then there is no warning
      expect(output).not.toContain('Warning');
      expect(output).toContain('Nothing to generate');
    },
    TIMEOUT
  );

  test(
    'gen-test finds titles with $a in the other tests files',
    async () => {
      //@Given a feature with the title "round <a>", and math.unit.test.ts with "round $a"
      const table = 'Examples:\n| a |\n| 1 |\n';
      write(
        'docs/features/math.feature',
        `Feature: demo\n\nScenario Outline: round <a>\n  Given a number <a>\n\n${table}`
      );
      write(
        'tests/math.unit.test.ts',
        `describe('demo', () => {
  test.each([{ a: 1 }])('round $a', ({ a }) => {
    //@Given a number <a>
    expect(a).toBe(1);
  });
});`
      );

      //@When calling gen-test with the feature file
      const { output } = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');

      //@Then a short message says that every scenario has a test
      expect(output).toBe('Nothing to generate: every scenario of docs/features/math.feature has a test.\n');
    },
    TIMEOUT
  );

  test.each([
    { args: 'pathGherkinInput=./docs/features/math.feature' },
    { args: 'pathGherkinInput=./docs/features' },
    { args: 'pathGherkinInput=./docs/features/math.feature pathOutput=./out/' }
  ])(
    'no tests are generated for a feature with only a summary',
    async ({ args }) => {
      //@Given a math.feature that has a summary and no scenarios
      write('docs/features/math.feature', 'Feature: math\n\n  Rounding and arithmetic rules.\n');

      //@When calling gen-test with <args>
      const { status, output } = run('gen-test', ...args.split(' '));

      //@Then no file is created
      expect(output).not.toContain('describe(');
      expect(fs.existsSync(path.join(cwd, 'tests'))).toBe(false);
      expect(fs.existsSync(path.join(cwd, 'out'))).toBe(false);

      //@And a short message says that the feature has no scenarios
      expect(output).toContain('Nothing to generate: docs/features/math.feature has no scenarios.');

      //@And the command should exit without an error code
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'two tests files for the same output',
    async () => {
      //@Given the tests files math.test.ts and math.test.tsx
      writeTests('math.test.ts', { name: 'round' });
      writeTests('math.test.tsx', { name: 'floor' });
      writeTests('text.test.ts', { name: 'trim' });

      //@When calling gen-doc with the tests folder
      const { status, output } = run('gen-doc', 'pathTestsInput=./tests');

      //@Then a short message names both files
      expect(output).toMatch(/Error: .*math\.test\.ts.*math\.test\.tsx/);

      //@Then math.feature is not written
      //@Then the features of the other tests files are written
      expect(list('docs/features')).toEqual(['text.feature']);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { steps: 'the same steps', result: 'failed' },
    { steps: 'different steps', result: 'undefined' }
  ])(
    'feature without tests in a batch',
    async ({ steps, result }) => {
      //@Given the feature files math/round.feature and math/floor.feature with <steps>
      const hasSameSteps = steps === 'the same steps';
      writeFeature('math/round.feature', { name: 'round' });
      writeFeature('math/floor.feature', { name: 'floor', steps: hasSameSteps ? '' : ' to floor' });

      //@Given a tests file only for round
      writeTests('math/round.test.ts', { name: 'round' });

      //@When calling gen-report with the folder docs/features/math
      const { status, output } = run('gen-report', 'pathFeatureInput=./docs/features/math');

      //@Then round is reported as passed and floor as <result>
      expect(output).toContain(`2 scenarios (1 ${result}, 1 passed)`);

      //@Then a short message names math/floor.feature and the tests file it needs
      expect(output).toMatch(/Warning: .*math\/floor\.feature.*tests\/math\/floor\.test\.ts/);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );
});
