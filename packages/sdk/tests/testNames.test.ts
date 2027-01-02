import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const JEST = path.join(SDK_ROOT, 'node_modules/jest/bin/jest.js');
const TIMEOUT = 60000;

const FEATURE = `Feature: math

Scenario: add
  Given a number 1
  Then the sum is 2
`;

const OUTLINE = `Feature: math

Scenario Outline: add <a>
  Given a number <a>
  Then the sum is <b>

Examples:
  | a | b |
  | 1 | 2 |
  | 2 | 3 |
`;

/** The code that gen-test writes for a step that has no code yet. */
const PENDING = /\/\/ TODO: implement assertions here;\n\s*return "pending";/g;

describe('test names that point to the feature file', () => {
  let cwd = '';

  /** A project where `jest-bdd-generator` can be imported by its name. */
  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'test-names-'));
    fs.mkdirSync(path.join(cwd, 'node_modules'));
    fs.symlinkSync(SDK_ROOT, path.join(cwd, 'node_modules/jest-bdd-generator'), 'junction');
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };`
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

  function runNode(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, args, { cwd });
    return { status, output: `${stdout}${stderr}` };
  }

  function jbgen(...args: string[]) {
    return runNode(path.join(SDK_ROOT, 'bin/jbgen.js'), ...args);
  }

  function genTest(...args: string[]) {
    // Without pathOutput, the code for a tests file that exists is only printed.
    const result = jbgen(
      'test',
      'pathGherkinInput=./docs/features/math.feature',
      'pathOutput=./tests/math.test.ts',
      ...args
    );
    expect(result).toMatchObject({ status: 0 });
    return read('tests/math.test.ts');
  }

  /** The titles of the tests, as they are in the code. */
  function getTitles(code: string) {
    return [...code.matchAll(/(?:test|it)(?:\.each\([\s\S]*?\))?\(\s*"([^"]*)"/g)].map(([, title]) => title);
  }

  /** Fills the code of every step that gen-test left pending. */
  function implement(code: string, assertion = 'expect(1).toBe(1);') {
    return code.replace(PENDING, assertion);
  }

  test(
    'a new test has the feature file and the line of its scenario',
    async () => {
      //@Given a feature file docs/features/math.feature with the scenario "add" on line 3
      write('docs/features/math.feature', FEATURE);

      //@When calling jbgen test
      const code = genTest();

      //@Then the title of the new test is "add (docs/features/math.feature:3)"
      expect(getTitles(code)).toEqual(['add (docs/features/math.feature:3)']);

      //@And Jest shows that title when the test fails
      write('tests/math.test.ts', implement(code, 'expect(1 + 1).toBe(3);'));
      const { status, output } = runNode(JEST, '--ci');
      expect(status).toBe(1);
      expect(output).toContain('math › add (docs/features/math.feature:3)');
    },
    TIMEOUT
  );

  test(
    'the title of a Scenario Outline',
    async () => {
      //@Given a feature file with the Scenario Outline "add <a>" on line 3
      write('docs/features/math.feature', OUTLINE);

      //@When calling jbgen test
      const code = genTest();

      //@Then the title of the new test is "add <a> (docs/features/math.feature:3)"
      expect(getTitles(code)).toEqual(['add <a> (docs/features/math.feature:3)']);

      //@And Jest shows that title for each example
      write('tests/math.test.ts', implement(code));
      const { status, output } = runNode(JEST, '--ci', '--verbose');
      expect(status).toBe(0);
      expect(output.match(/add <a> \(docs\/features\/math\.feature:3\)/g)).toHaveLength(2);
    },
    TIMEOUT
  );

  test(
    'the other commands read the title without the feature file',
    async () => {
      //@Given tests that jbgen test generated, with the feature file in their titles
      write('docs/features/math.feature', `${FEATURE}\n${OUTLINE.replace('Feature: math\n', '')}`);
      const code = implement(genTest());
      write('tests/math.test.ts', code);
      expect(getTitles(code)).toEqual([
        'add (docs/features/math.feature:3)',
        'add <a> (docs/features/math.feature:8)'
      ]);

      //@When calling jbgen report
      const report = jbgen('report');

      //@Then each scenario has its own Jest result
      expect(report.output).toContain('3 scenarios (3 passed)');
      expect(report.status).toBe(0);

      //@When calling jbgen doc
      const doc = jbgen('doc', 'pathTestsInput=./tests/math.test.ts', 'pathOutput=./generated.feature');
      expect(doc).toMatchObject({ status: 0 });

      //@Then the names of the scenarios have no feature file
      const feature = read('generated.feature');
      expect(feature).toMatch(/Scenario: add\n/);
      expect(feature).toMatch(/Scenario Outline: add <a>\n/);
      expect(feature).not.toContain('.feature:');

      //@When calling jbgen comments
      const comments = jbgen(
        'comments',
        'pathTestsInput=./tests/math.test.ts',
        'pathOutput=./commented.test.ts'
      );
      expect(comments).toMatchObject({ status: 0 });

      //@Then the titles of the tests stay the same
      expect(getTitles(read('commented.test.ts'))).toEqual(getTitles(code));

      //@When calling jbgen test again
      genTest();

      //@Then the tests file stays the same
      expect(read('tests/math.test.ts')).toBe(code);
    },
    TIMEOUT
  );

  test(
    'the line follows the scenario',
    async () => {
      //@Given tests that jbgen test generated
      write('docs/features/math.feature', FEATURE);
      const code = implement(genTest());
      write('tests/math.test.ts', code);

      //@And the scenario moves to another line of the feature file
      write('docs/features/math.feature', FEATURE.replace('\nScenario', '\n# the first numbers\n\nScenario'));

      //@When calling jbgen test again
      const updated = genTest();

      //@Then only the line in the title of its test changes
      expect(updated).toBe(code.replace('math.feature:3', 'math.feature:5'));
    },
    TIMEOUT
  );

  test(
    'tests without the feature file in their titles stay as they are',
    async () => {
      //@Given tests of version 0.3.1, with the names of the scenarios as titles
      const oldTests = `import { describe, test, expect } from '@jest/globals';

describe('math', () => {
  test('add', async () => {
    //@Given a number 1
    const input = 1;

    //@Then the sum is 2
    expect(input + 1).toBe(2);
  });
});
`;
      write('tests/math.test.ts', oldTests);

      //@When calling jbgen test with one more scenario in the feature file
      write('docs/features/math.feature', `${FEATURE}\nScenario: subtract\n  Given nothing to subtract\n`);
      const code = genTest();

      //@Then the titles of the existing tests do not change
      //@And only the new test has the feature file in its title
      expect(getTitles(code.replace(/'/g, '"'))).toEqual(['add', 'subtract (docs/features/math.feature:7)']);
      expect(code).toContain('expect(input + 1).toBe(2);');

      //@And jbgen report has a passed result for every scenario
      write('tests/math.test.ts', implement(code));
      const { status, output } = jbgen('report');
      expect(output).toContain('2 scenarios (2 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'the path is the one from the folder of the command',
    async () => {
      //@Given the command runs in the folder of the project
      write('docs/features/math.feature', FEATURE);

      //@When calling jbgen test with the full path of the feature file
      const result = jbgen('test', `pathGherkinInput=${path.join(cwd, 'docs', 'features', 'math.feature')}`);
      expect(result).toMatchObject({ status: 0 });

      //@Then the title has the path from the folder of the project, with forward slashes
      expect(getTitles(read('tests/math.test.ts'))).toEqual(['add (docs/features/math.feature:3)']);
    },
    TIMEOUT
  );

  test(
    'code that is not generated from a file has the name only',
    async () => {
      //@Given the SDK generates tests from the text of a feature, without its path
      write('input.feature', FEATURE);
      const script = `
        const { TestGeneratorFromSource } = require('jest-bdd-generator/lib/gherkin-to-test');
        const generator = new TestGeneratorFromSource();
        const steps = generator.compileKnownStepsFromSource('', 'math.test.ts');
        const feature = require('fs').readFileSync('input.feature').toString();
        console.log(generator.generateJestFromGherkin(steps, feature));`;

      //@When generating the tests
      const { status, output } = runNode('-e', script);

      //@Then the title of the new test is the name of the scenario
      expect(status).toBe(0);
      expect(getTitles(output)).toEqual(['add']);
    },
    TIMEOUT
  );

  test(
    'a test.todo() of version 0.3.1 keeps its title',
    async () => {
      //@Given a tests file with test.todo("add") for the scenario "add"
      write('docs/features/math.feature', FEATURE);
      write(
        'tests/math.test.ts',
        `import { describe, test } from '@jest/globals';\n\ndescribe('math', () => {\n  test.todo('add');\n});\n`
      );

      //@When calling jbgen test
      const code = genTest();

      //@Then the test gets the code of its steps
      expect(code).toContain('//@Given a number 1');
      expect(code).not.toContain('test.todo');

      //@And its title is still "add"
      expect(getTitles(code)).toEqual(['add']);
    },
    TIMEOUT
  );

  test(
    'a scenario in a Rule',
    async () => {
      //@Given a feature file with the scenario "add" on line 6, inside a Rule
      write(
        'docs/features/math.feature',
        `Feature: math\n\nRule: sums\n  Only whole numbers.\n\n  Scenario: add\n    Given a number 1\n`
      );

      //@When calling jbgen test
      const code = genTest();

      //@Then the title of the new test is "add (docs/features/math.feature:6)"
      expect(getTitles(code)).toEqual(['add (docs/features/math.feature:6)']);
    },
    TIMEOUT
  );

  test(
    'tests that use it()',
    async () => {
      //@Given a tests file that only imports it()
      write(
        'tests/math.test.ts',
        `import { describe, it, expect } from '@jest/globals';\n\ndescribe('math', () => {\n  it('add', () => {\n    //@Given a number 1\n    const input = 1;\n\n    //@Then the sum is 2\n    expect(input + 1).toBe(2);\n  });\n});\n`
      );

      //@When calling jbgen test with a new scenario
      write('docs/features/math.feature', `${FEATURE}\nScenario: subtract\n  Given a number 1\n`);
      const code = genTest();

      //@Then the new test is an it() with the feature file and the line in its title
      expect(code).toContain('it("subtract (docs/features/math.feature:7)"');
      expect(getTitles(code)).toEqual(['add', 'subtract (docs/features/math.feature:7)']);
    },
    TIMEOUT
  );

  test.each([
    {
      place: 'the name of a scenario',
      file: 'docs/features/math.feature',
      name: 'add (fast)',
      title: 'add (fast) (docs/features/math.feature:3)'
    },
    {
      place: 'the name of a folder',
      file: 'docs/features/v2 (beta)/math.feature',
      name: 'add',
      title: 'add (docs/features/v2 (beta)/math.feature:3)'
    }
  ])(
    'brackets in a name or a folder',
    async ({ file, name, title }) => {
      //@Given a feature file <file> with the scenario <name>
      write(file, FEATURE.replace('Scenario: add', `Scenario: ${name}`));
      const testsFile = file.replace('docs/features', 'tests').replace(/\.feature$/, '.test.ts');

      //@When calling jbgen test
      const result = jbgen('test', `pathGherkinInput=./${file}`, `pathOutput=./${testsFile}`);
      expect(result).toMatchObject({ status: 0 });
      const code = read(testsFile);

      //@Then the title of the new test is <title>
      expect(getTitles(code)).toEqual([title]);

      //@And jbgen report has a passed result for the scenario
      write(testsFile, implement(code));
      const report = jbgen('report');
      expect(report.output).toContain('1 scenario (1 passed)');
      expect(report.status).toBe(0);

      //@And jbgen doc names the scenario <name>
      const doc = jbgen('doc', `pathTestsInput=./${testsFile}`, 'pathOutput=./generated.feature');
      expect(doc).toMatchObject({ status: 0 });
      expect(read('generated.feature')).toContain(`Scenario: ${name}\n`);
    },
    TIMEOUT
  );
});
