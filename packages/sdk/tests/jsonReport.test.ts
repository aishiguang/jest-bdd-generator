import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const FEATURE = `Feature: math

Scenario: add
  Given a number 1
  Then the sum is 2

Scenario: subtract
  Given a number 1
  Then the difference is 0
`;

/** The tests of FEATURE. `sum` is the value that the first scenario checks. */
function getTests(sum = 2) {
  return `import { describe, test, expect } from '@jest/globals';

describe('math', () => {
  test('add', () => {
    //@Given a number 1
    const input = 1;

    //@Then the sum is 2
    expect(input + 1).toBe(${sum});
  });

  test('subtract', () => {
    //@Given a number 1
    const input = 1;

    //@Then the difference is 0
    expect(input - 1).toBe(0);
  });
});
`;
}

const NO_COUNTS = { passed: 0, failed: 0, pending: 0, undefined: 0, ambiguous: 0, skipped: 0 };

describe('jbgen report --json', () => {
  let cwd = '';

  /** A project where `jest-bdd-generator` can be imported by its name. */
  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'json-report-'));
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

  function runNode(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, args, { cwd });
    return { status, stdout: stdout.toString(), stderr: stderr.toString() };
  }

  /** Runs a command with `--json`, and reads its output. */
  function runJson(command: string, ...args: string[]) {
    const bin = command === 'gen-report' ? ['gen-report'] : ['jbgen', command];
    const { status, stdout, stderr } = runNode(
      path.join(SDK_ROOT, `bin/${bin[0]}.js`),
      ...bin.slice(1),
      ...args,
      '--json'
    );
    let json: any;
    expect(() => (json = JSON.parse(stdout))).not.toThrow();
    return { status, json, stdout, stderr };
  }

  /** The line of a text in a file, counted from 1. */
  function lineOf(content: string, text: string) {
    return content.split('\n').findIndex((line) => line.includes(text)) + 1;
  }

  test(
    'all the scenarios pass',
    async () => {
      //@Given a feature whose scenarios all pass
      write('docs/features/math.feature', FEATURE);
      write('tests/math.test.ts', getTests());

      //@When calling jbgen report --json
      const { status, json, stdout } = runJson('report');

      //@Then the standard output is only one JSON object
      expect(stdout.trim().startsWith('{')).toBe(true);

      //@And it has "success" true, the counts of scenarios and steps, the HTML report and no failures
      expect(json).toEqual({
        success: true,
        reports: ['docs/reports/tests-report.html'],
        scenarios: { ...NO_COUNTS, total: 2, passed: 2 },
        steps: { ...NO_COUNTS, total: 4, passed: 4 },
        failures: []
      });
      expect(fs.existsSync(path.join(cwd, 'docs/reports/tests-report.html'))).toBe(true);

      //@And the command exits with 0
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'a step fails an assertion',
    async () => {
      //@Given a scenario whose Then step fails an expect() in Jest
      const tests = getTests(3);
      write('docs/features/math.feature', FEATURE);
      write('tests/math.test.ts', tests);

      //@When calling jbgen report --json
      const { status, json } = runJson('report');

      //@Then the failure has the feature file, the line and the name of the scenario
      //@And the text and the line of the failing step, and the message of Jest
      //@And the expected and received values of Jest
      //@And the tests file and the line of the code of the step
      expect(json.success).toBe(false);
      expect(json.scenarios).toEqual({ ...NO_COUNTS, total: 2, passed: 1, failed: 1 });
      expect(json.failures).toEqual([
        {
          feature: 'docs/features/math.feature',
          line: 3,
          scenario: 'add',
          status: 'failed',
          step: { text: 'Then the sum is 2', line: 5 },
          message: expect.stringContaining('toBe'),
          expected: '3',
          received: '2',
          code: { file: 'tests/math.test.ts', line: lineOf(tests, '//@Then the sum is 2') }
        }
      ]);
      expect(json.failures[0].message).not.toMatch(/\u001b\[/);

      //@And the command exits with 1
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'an example of a Scenario Outline fails',
    async () => {
      //@Given a Scenario Outline whose second example fails
      write(
        'docs/features/math.feature',
        `Feature: math

Scenario Outline: add
  Given a number <a>
  Then the sum is <b>

Examples:
  | a | b |
  | 1 | 2 |
  | 2 | 4 |
`
      );
      write(
        'tests/math.test.ts',
        `import { describe, test, expect } from '@jest/globals';

describe('math', () => {
  test.each([
    { a: 1, b: 2 },
    { a: 2, b: 4 }
  ])('add', ({ a, b }) => {
    //@Given a number <a>
    const input = a;

    //@Then the sum is <b>
    expect(input + 1).toBe(b);
  });
});
`
      );

      //@When calling jbgen report --json
      const { json } = runJson('report');

      //@Then the failure has the line of the scenario and the line of the example
      expect(json.scenarios).toMatchObject({ total: 2, passed: 1, failed: 1 });
      expect(json.failures).toEqual([
        expect.objectContaining({
          line: 3,
          exampleLine: 10,
          scenario: 'add',
          step: { text: 'Then the sum is 4', line: 5 },
          expected: '4',
          received: '3'
        })
      ]);
    },
    TIMEOUT
  );

  test.each([
    { problem: 'a step that no tests file has', status: 'undefined' },
    { problem: 'no test in the tests file', status: 'failed' }
  ])(
    'a scenario fails without an assertion',
    async ({ problem, status }) => {
      //@Given a scenario with <problem>
      const scenario =
        problem === 'a step that no tests file has'
          ? 'Scenario: add\n  Given a number 1\n  Then the product is 1\n'
          : 'Scenario: multiply\n  Given a number 1\n';
      write('docs/features/math.feature', `Feature: math\n\n${scenario}`);
      write('tests/math.test.ts', getTests());

      //@When calling jbgen report --json
      const result = runJson('report');

      //@Then the failure has the status <status> and the step
      expect(result.json.failures).toEqual([
        expect.objectContaining({
          line: 3,
          status,
          step:
            status === 'undefined'
              ? { text: 'Then the product is 1', line: 5 }
              : { text: 'Given a number 1', line: 4 }
        })
      ]);

      //@And the command exits with 1
      expect(result.status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'pending steps are counted, but are not failures',
    async () => {
      //@Given a scenario with a step that still returns 'pending'
      write('docs/features/math.feature', FEATURE);
      write(
        'tests/math.test.ts',
        getTests()
          .replace("test('subtract', () => {", "test('subtract', async () => {")
          .replace('expect(input - 1).toBe(0);', "// TODO: implement assertions here;\n    return 'pending';")
      );

      //@When calling jbgen report --json
      const { status, json } = runJson('report');

      //@Then the count of pending scenarios is 1
      expect(json.scenarios).toEqual({ ...NO_COUNTS, total: 2, passed: 1, pending: 1 });

      //@And there are no failures, and "success" is true
      expect(json).toMatchObject({ success: true, failures: [] });
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'an option that is not valid',
    async () => {
      //@Given pathFeatureInput is a folder that does not exist
      write('tests/math.test.ts', getTests());

      //@When calling jbgen report --json
      const { status, json } = runJson('report', 'pathFeatureInput=./missing');

      //@Then the standard output is a JSON object with "success" false and the error
      expect(json).toEqual({ success: false, error: expect.stringContaining('missing') });

      //@And the command exits with 1
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'the old command name',
    async () => {
      write('docs/features/math.feature', FEATURE);
      write('tests/math.test.ts', getTests());

      //@When calling gen-report --json
      const { json, stdout, stderr } = runJson('gen-report');

      //@Then the standard output is the same JSON object
      expect(json).toMatchObject({ success: true, scenarios: { total: 2, passed: 2 } });

      //@And the warning about the old name is only in the standard error
      expect(stderr).toContain('gen-report will be removed');
      expect(stdout).not.toContain('Warning');
    },
    TIMEOUT
  );

  test(
    'the SDK returns the same object',
    async () => {
      write('docs/features/math.feature', FEATURE);
      write('tests/math.test.ts', getTests(3));
      // It has to be a file: the workers of Jest would run the code of `node -e` again.
      write(
        'call.cjs',
        `const { runTests, runTestsWithSummary } = require('jest-bdd-generator');
runTestsWithSummary().then(async (summary) => {
  const passed = await runTests();
  require('fs').writeFileSync('result.json', JSON.stringify({ summary, passed }));
});`
      );

      //@When calling runTestsWithSummary() of the SDK
      runNode('call.cjs');
      const { summary, passed } = JSON.parse(fs.readFileSync(path.join(cwd, 'result.json')).toString());

      //@Then it returns the object that jbgen report --json prints
      expect(summary).toEqual(runJson('report').json);

      //@And runTests() still returns whether the scenarios passed
      expect(passed).toBe(false);
    },
    TIMEOUT
  );

  test(
    '--help shows --json',
    async () => {
      //@When calling jbgen report --help
      const { status, stdout } = runNode(path.join(SDK_ROOT, 'bin/jbgen.js'), 'report', '--help');

      //@Then the help has --json and what it prints
      expect(status).toBe(0);
      expect(stdout).toMatch(/\[--json\]/);
      expect(stdout).toMatch(/--json +Print one JSON object/);
    },
    TIMEOUT
  );

  test(
    'a feature file in a subfolder',
    async () => {
      //@Given the feature file docs/features/math/round.feature, whose scenario fails
      write('docs/features/math/round.feature', FEATURE);
      write('tests/math/round.test.ts', getTests(3));

      //@When calling jbgen report --json with that feature file
      const { json } = runJson('report', 'pathFeatureInput=./docs/features/math/round.feature');

      //@Then the failure has the path docs/features/math/round.feature
      expect(json.failures).toEqual([
        expect.objectContaining({
          feature: 'docs/features/math/round.feature',
          code: expect.objectContaining({ file: 'tests/math/round.test.ts' })
        })
      ]);

      //@And the report is docs/reports/math/round-report.html
      expect(json.reports).toEqual(['docs/reports/math/round-report.html']);
      expect(fs.existsSync(path.join(cwd, json.reports[0]))).toBe(true);
    },
    TIMEOUT
  );

  test(
    'a step of the Background fails',
    async () => {
      //@Given a feature whose Background has a step that fails in Jest
      write(
        'docs/features/math.feature',
        `Feature: math\n\nBackground:\n  Given a number 1\n\nScenario: add\n  Then the sum is 2\n`
      );
      write(
        'tests/math.test.ts',
        `import { describe, test, expect } from '@jest/globals';\n\ndescribe('math', () => {\n  test('add', () => {\n    //@Given a number 1\n    expect(1).toBe(0);\n\n    //@Then the sum is 2\n    expect(1 + 1).toBe(2);\n  });\n});\n`
      );

      //@When calling jbgen report --json
      const { json } = runJson('report');

      //@Then the failing step has the line of the Background
      expect(json.failures).toEqual([
        expect.objectContaining({
          line: 6,
          step: { text: 'Given a number 1', line: 4 },
          expected: '0',
          received: '1',
          code: { file: 'tests/math.test.ts', line: 5 }
        })
      ]);
    },
    TIMEOUT
  );

  test(
    'a test fails outside of its steps',
    async () => {
      //@Given a test whose beforeEach() throws an error
      write('docs/features/math.feature', FEATURE);
      write(
        'tests/math.test.ts',
        getTests()
          .replace('describe, test, expect', 'beforeEach, describe, test, expect')
          .replace(
            "describe('math', () => {\n",
            "describe('math', () => {\n  beforeEach(() => {\n    throw new Error('the database is down');\n  });\n\n"
          )
      );

      //@When calling jbgen report --json
      const { status, json } = runJson('report');

      //@Then the failure has the status "failed" and the error of the hook in its message
      expect(json.scenarios).toMatchObject({ total: 2, failed: 2 });
      json.failures.forEach((failure: { status: string; message: string }) => {
        expect(failure.status).toBe('failed');
        expect(failure.message).toContain('the database is down');
      });
      expect(status).toBe(1);
    },
    TIMEOUT
  );
});
