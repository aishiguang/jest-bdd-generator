import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const IMPORTS = `import { describe, test, expect, beforeEach } from '@jest/globals';\n`;

/** A feature with one scenario, which passes when `result` is 1. */
function getFeature(name: string) {
  return `Feature: ${name}\n\nScenario: shared\n  Given a shared step\n  Then it is done\n`;
}
function getTest(name: string, { result = 1, setup = '', lastStatement = '', timeout = 5000 } = {}) {
  return `${IMPORTS}
describe('${name}', () => {
  ${setup}
  test('shared', async () => {
    //@Given a shared step
    expect(1).toBe(1);

    //@Then it is done
    expect(1).toBe(${result});
    ${lastStatement}
  }, ${timeout});
});
`;
}

describe('gen-report bugs fixed in 1.x', () => {
  let cwd = '';

  function createProject(prefix: string) {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', prefix));
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };`
    );
  }

  beforeEach(() => createProject('report-'));

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    const fullPath = path.join(cwd, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  function writePair(name: string, options?: Parameters<typeof getTest>[1]) {
    write(`docs/features/${name}.feature`, getFeature(name));
    write(`tests/${name}.test.ts`, getTest(name, options));
  }

  function run(command: string, ...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, `bin/${command}.js`), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  function genReport(name: string) {
    return run(
      'gen-report',
      `pathTestsInput=./tests/${name}.test.ts`,
      `pathFeatureInput=./docs/features/${name}.feature`
    );
  }

  test(
    'several test files share the same steps',
    async () => {
      //@Given two test files with the same steps and scenario names
      writePair('alpha');
      writePair('beta', { result: 2 });

      //@When calling gen-report without arguments
      const { status, output } = run('gen-report');

      //@Then no step is ambiguous
      expect(output).not.toContain('ambiguous');

      //@Then each scenario has the result of its own test file
      expect(output).toContain('2 scenarios (1 failed, 1 passed)');
      expect(output).toMatch(/Scenario: shared # docs\/features\/beta\.feature/);
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'another test file name starts with the feature name',
    async () => {
      //@Given the test files of math and mathExtra
      writePair('math');
      write('tests/mathExtra.test.ts', getTest('extra', { result: 2 }));
      // This one comes first in the folder.
      write('tests/aftermath.test.ts', getTest('extra', { result: 2 }));

      //@When calling gen-report with only the feature file of math
      const { status, output } = run('gen-report', 'pathFeatureInput=./docs/features/math.feature');

      //@Then the scenario has the result of the math test file
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'test file with another name than the feature file',
    async () => {
      //@Given a feature file and a test file with different names
      write('docs/features/alpha.feature', getFeature('alpha'));
      write('tests/other.test.ts', getTest('alpha'));

      //@When calling gen-report with both paths
      const { output } = run(
        'gen-report',
        'pathTestsInput=./tests/other.test.ts',
        'pathFeatureInput=./docs/features/alpha.feature'
      );

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test.each([{ pathType: 'relative' }, { pathType: 'absolute' }])(
    'paths without a leading dot',
    async ({ pathType }) => {
      //@Given two features with a test file each
      writePair('alpha');
      writePair('beta');

      //@When calling gen-report with a <pathType> path to one of them
      const root = pathType === 'absolute' ? `${cwd}${path.sep}` : '';
      const { output } = run(
        'gen-report',
        `pathTestsInput=${root}tests/alpha.test.ts`,
        `pathFeatureInput=${root}docs/features/alpha.feature`
      );

      //@Then only that feature is reported
      expect(output).toContain('1 scenario (1 passed)');
      expect(fs.readdirSync(path.join(cwd, 'docs/reports'))).toEqual(['alpha-report.html']);
    },
    TIMEOUT
  );

  test(
    'project folder with special characters',
    async () => {
      //@Given a project folder with spaces, parentheses and a plus sign
      fs.rmSync(cwd, { recursive: true, force: true });
      createProject('my (new) c++ app-');
      writePair('alpha', { result: 2 });

      //@When calling gen-report API
      const { output } = genReport('alpha');

      //@Then the failing step has the error of Jest
      expect(output).toContain('2 steps (1 failed, 1 passed)');
      expect(output).toContain('expect(received).toBe(expected)');
    },
    TIMEOUT
  );

  test(
    'error of a failing step is shown once',
    async () => {
      //@Given a test that fails in its last step
      writePair('alpha', { result: 2 });

      //@When calling gen-report API
      const { output } = genReport('alpha');
      // Jest prints its own report too. Only the failures that Cucumber prints are checked.
      const failures = output.slice(output.indexOf('Failures:'), output.indexOf('1 scenario (1 failed)'));
      const count = (text: string) => failures.split(text).length - 1;

      //@Then the failure shows the message of Jest once, without a second Error prefix
      expect(failures).not.toContain('Error: Error:');
      expect(count('Error: expect(received).toBe(expected)')).toBe(1);

      //@Then the stack trace of the test is shown once
      expect(count(`alpha.test.ts:`)).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { place: 'a beforeEach', message: 'hook is broken' },
    { place: 'a timeout', message: 'Exceeded timeout' }
  ])(
    'test fails outside of its steps',
    async ({ place, message }) => {
      //@Given a test that fails in <place>
      writePair(
        'alpha',
        place === 'a timeout'
          ? { lastStatement: 'await new Promise(() => {});', timeout: 200 }
          : { setup: `beforeEach(() => { throw new Error('hook is broken'); });` }
      );

      //@When calling gen-report API
      const { status, output } = genReport('alpha');

      //@Then the scenario is reported as failed with <message>
      expect(output).toContain('1 scenario (1 failed)');
      expect(output.slice(output.indexOf('Failures:'))).toContain(message);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'Jest takes more than 5 seconds',
    async () => {
      //@Given a test that takes more than 5 seconds
      writePair('alpha', {
        lastStatement: 'await new Promise((resolve) => setTimeout(resolve, 5500));',
        timeout: 10000
      });

      //@When calling gen-report API
      const { status, output } = genReport('alpha');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'examples that are not only numbers or only plain text',
    async () => {
      //@Given examples with booleans, null, quotes and mixed types
      write(
        'docs/features/values.feature',
        String.raw`Feature: values

Scenario Outline: rows
  Given flag <flag>
  When text is <text>
  Then mixed is <mixed>

Examples:
| flag  | text           | mixed |
| true  | "it's"         | 1     |
| false | "say \"hi\""   | "one" |
| true  | "C:\\\\temp"   | null  |
`
      );
      // Only the second row fails.
      write(
        'tests/values.test.ts',
        String.raw`${IMPORTS}
describe('values', () => {
  test.each([
    { flag: true, text: 'it\'s', mixed: 1 },
    { flag: false, text: 'say "hi"', mixed: 'one' },
    { flag: true, text: 'C:\\temp', mixed: null }
  ])('rows', async ({ flag, text, mixed }) => {
    //@Given flag <flag>
    expect(typeof flag).toBe('boolean');
    //@When text is <text>
    expect(typeof text).toBe('string');
    //@Then mixed is <mixed>
    expect(mixed).not.toBe('one');
  });
});
`
      );

      //@When calling gen-report API
      const { output } = genReport('values');

      //@Then each example has its own result
      expect(output).toContain('3 scenarios (1 failed, 2 passed)');
      expect(output).toContain('9 steps (1 failed, 8 passed)');
      expect(output).toContain('✖ Then mixed is "one"');
    },
    TIMEOUT
  );

  test(
    'report a feature file generated by gen-doc',
    async () => {
      //@Given a feature file that gen-doc generated from the tests
      write(
        'tests/values.test.ts',
        String.raw`${IMPORTS}
describe('values', () => {
  test('plain', async () => {
    //@Given nothing
    expect(1).toBe(1);
  });
  test.each([
    { num: -1.5, text: 'a | b', flag: true },
    { num: 2, text: 'C:\\temp "x"', flag: false }
  ])('rows', async ({ num, text, flag }) => {
    //@Given <num> and <text>
    expect(typeof num).toBe('number');
    //@Then flag is <flag>
    expect(typeof flag).toBe('boolean');
  });
});
`
      );
      const { status: statusDoc } = run(
        'gen-doc',
        'pathTestsInput=./tests/values.test.ts',
        'pathOutput=./docs/features/values.feature'
      );
      expect(statusDoc).toBe(0);

      //@When calling gen-report API
      const { status, output } = genReport('values');

      //@Then every scenario of the tests is reported as passed
      expect(output).toContain('3 scenarios (3 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  /**
   * A scenario with one parameter, and a test that passes when the value is not "wrong".
   * The values are source code, and `hello` is defined as "hi".
   */
  function writeWords(cells: string[], values: string[], step = 'the word <word>') {
    write(
      'docs/features/words.feature',
      `Feature: words\n\nScenario Outline: say\n  Given ${step}\n  Then it is right\n\nExamples:\n| word |\n${cells
        .map((cell) => `| ${cell} |`)
        .join('\n')}\n`
    );
    write(
      'tests/words.test.ts',
      `${IMPORTS}
const hello = 'hi';

describe('words', () => {
  test.each([${values.map((word) => `{ word: ${word} }`).join(', ')}])('say', ({ word }) => {
    //@Given ${step}
    expect(1).toBe(1);

    //@Then it is right
    expect(word).not.toBe('wrong');
  });
});
`
    );
  }

  test(
    'tests that are not implemented yet',
    async () => {
      //@Given tests that gen-test created from a feature file
      write('docs/features/math.feature', getFeature('math'));
      expect(run('gen-test', 'pathGherkinInput=./docs/features/math.feature').status).toBe(0);

      //@When calling gen-report
      const { status, output } = genReport('math');

      //@Then the scenario is reported as pending and not as passed
      expect(output).toContain('1 scenario (1 pending)');
      expect(output).toContain('2 steps (1 pending, 1 skipped)');

      //@Then the command should exit without an error code
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'pending and failed tests together',
    async () => {
      //@Given a test that is not implemented yet and a test that fails
      write('docs/features/math.feature', getFeature('math'));
      expect(run('gen-test', 'pathGherkinInput=./docs/features/math.feature').status).toBe(0);
      writePair('other', { result: 2 });

      //@When calling gen-report
      const { status, output } = run('gen-report');

      //@Then one scenario is reported as pending and one as failed
      expect(output).toContain('2 scenarios (1 failed, 1 pending)');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'example that the tests do not have',
    async () => {
      //@Given a feature file with an example that is not in the test
      writeWords(['"hello"', '"other"'], ["'hello'"]);

      //@When calling gen-report
      const { status, output } = genReport('words');

      //@Then the scenario is reported as failed, because Jest has no result for it
      expect(output).toContain('2 scenarios (1 failed, 1 passed)');
      expect(output).toContain('Jest has no result for this scenario');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'tests that are implemented in part',
    async () => {
      //@Given a test with one implemented step and one step with a TODO
      write('docs/features/math.feature', getFeature('math'));
      write(
        'tests/math.test.ts',
        getTest('math').replace(
          /(\/\/@Then it is done\n)\s+expect\(1\)\.toBe\(1\);/,
          `$1    return 'pending';`
        )
      );

      //@When calling gen-report
      const { output } = genReport('math');

      //@Then the first step is reported as passed and the second as pending
      expect(output).toContain('2 steps (1 pending, 1 passed)');
    },
    TIMEOUT
  );

  test.each([
    { cell: 'hello', value: 'hello' },
    { cell: '"hello"', value: `'hello'` },
    { cell: `[1, 2].join('/')`, value: `[1, 2].join('/')` },
    { cell: 'hello.length', value: 'hello.length' },
    { cell: '', value: 'undefined' }
  ])(
    'cells of the examples are JavaScript or JSON',
    async ({ cell, value }) => {
      //@Given a feature file with <cell> in its examples and a test with <value>
      writeWords([cell], [value]);

      //@When calling gen-report
      const { status, output } = genReport('words');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { cell: 'hello', fix: '"hello"' },
    { cell: 'hello world', fix: '"hello world"' },
    { cell: '5', fix: '"5"' },
    { cell: '', fix: '""' }
  ])(
    'text without quotes is not a string',
    async ({ cell, fix }) => {
      //@Given a feature file with <cell> without quotes and a test with the same text as a string
      writeWords([cell], [JSON.stringify(cell)]);

      //@When calling gen-report
      const { status, output } = genReport('words');

      //@Then the scenario is reported as failed
      expect(output).toContain('1 scenario (1 failed)');

      //@Then the message says that the cell needs quotes, with <fix>
      expect(output).toContain(`the tests have the text ${fix}`);
      expect(output).toContain('JavaScript or JSON');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'identifiers and strings in the same examples',
    async () => {
      //@Given examples with an identifier and a string of the same name, where only the string fails
      writeWords(['hello', '"hello"'], [`'hello'`, 'hello'].reverse());
      const file = path.join(cwd, 'tests/words.test.ts');
      const tests = fs.readFileSync(file).toString();
      fs.writeFileSync(file, tests.replace(`not.toBe('wrong')`, `toBe('hi')`));

      //@When calling gen-report
      const { output } = genReport('words');

      //@Then one scenario is reported as passed and one as failed
      expect(output).toContain('2 scenarios (1 failed, 1 passed)');
      expect(output).toContain('Given the word "hello"');
    },
    TIMEOUT
  );

  test(
    'identifier that the tests do not define',
    async () => {
      //@Given tests that gen-test created from a cell with an identifier
      writeWords(['hello'], []);
      fs.rmSync(path.join(cwd, 'tests'), { recursive: true });
      expect(run('gen-test', 'pathGherkinInput=./docs/features/words.feature').status).toBe(0);

      //@When calling gen-report
      const { status, output } = genReport('words');

      //@Then the scenario is reported as failed, because the identifier is not defined
      expect(output).toContain('1 scenario (1 failed)');
      expect(output).toContain('hello is not defined');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'cells with another format than the generated tests',
    async () => {
      //@Given a tests file that defines an identifier, and JSON and expressions without spaces in the examples
      const cells = [
        'hello',
        'hello+1',
        '{"a":[1,2,],"b c":"it\'s"}',
        '[ "x",hello ]',
        `'say "x"'`,
        '1.50',
        ''
      ];
      writeWords(cells, ['1']);

      //@When calling gen-test and then gen-report with its output
      const generated = run(
        'gen-test',
        'pathGherkinInput=./docs/features/words.feature',
        'pathOutput=./tests/words.test.ts'
      );
      expect(generated.status).toBe(0);
      const { status, output } = genReport('words');

      //@Then every example is reported as passed
      expect(output).toContain('7 scenarios (7 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'quotes around the parameter in the step',
    async () => {
      //@Given a step with "<word>" and an identifier in the examples
      writeWords(['hello'], ['hello'], 'the word "<word>"');

      //@When calling gen-report
      const { output } = genReport('words');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test(
    'gen-doc writes identifiers without quotes',
    async () => {
      //@Given a test with identifiers, other expressions and strings in its examples
      writeWords([], ['hello', `['a', 'b'].join('|')`, `'hello'`, '-hello.length', '{\n a: 1 }']);

      //@When calling gen-doc and then gen-report with its output
      const args = ['pathTestsInput=./tests/words.test.ts', 'pathOutput=./docs/features/words.feature'];
      expect(run('gen-doc', ...args).status).toBe(0);
      const { status, output } = genReport('words');

      //@Then only the strings have quotes in the feature file
      const feature = fs.readFileSync(path.join(cwd, 'docs/features/words.feature')).toString();
      const cells = [...feature.matchAll(/^\| +(.*?) +\|$/gm)].map(([, cell]) => cell);
      expect(cells).toEqual([
        'word',
        'hello',
        `['a', 'b'].join('\\|')`,
        '"hello"',
        '-hello.length',
        '{ a: 1 }'
      ]);

      //@Then every scenario of the tests is reported as passed
      expect(output).toContain('5 scenarios (5 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'same step with text and numbers',
    async () => {
      //@Given two scenarios with the same step, one with an identifier and one with numbers
      writeWords(['hello', '"5"'], ['hello', `'5'`]);
      const feature = fs.readFileSync(path.join(cwd, 'docs/features/words.feature')).toString();
      const tests = fs.readFileSync(path.join(cwd, 'tests/words.test.ts')).toString();
      write(
        'docs/features/words.feature',
        `${feature}\nScenario Outline: count\n  Given the word <n>\n\nExamples:\n| n |\n| 5 |\n| 7 |\n`
      );
      write(
        'tests/words.test.ts',
        tests.replace(
          /\}\);\n$/,
          `  test.each([{ n: 5 }, { n: 7 }])('count', ({ n }) => {
    //@Given the word <n>
    expect(typeof n).toBe('number');
  });
});
`
        )
      );

      //@When calling gen-report
      const { output } = genReport('words');

      //@Then no step is ambiguous
      expect(output).not.toContain('ambiguous');

      //@Then both scenarios are reported as passed
      expect(output).toContain('4 scenarios (4 passed)');
    },
    TIMEOUT
  );
});
