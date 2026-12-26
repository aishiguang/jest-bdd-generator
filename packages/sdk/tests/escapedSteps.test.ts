import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const FEATURE = './docs/features/share.feature';
const TESTS = './tests/share.test.ts';

function getFeature(step: string) {
  return `Feature: share\n\nScenario: divide\n  Given ${step}\n  Then it is done\n`;
}

function getTests(step: string, moreTests: string = '') {
  return `import { describe, test, expect } from '@jest/globals';

describe('share', () => {
  test('divide', () => {
    //@Given ${step}
    const share = 9 / 3;

    //@Then it is done
    if (share !== 3) throw new Error();
  });
${moreTests}});
`;
}

describe('Step comments of version 0.3 with a backslash', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'escaped-'));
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

  function run(command: string, ...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, `bin/${command}.js`), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  test.each([
    { comment: 'N \\/ 3', feature: 'N / 3' },
    { comment: 'N / 3', feature: 'N / 3' },
    { comment: 'N \\/ 3', feature: 'N \\/ 3' },
    { comment: 'N / 3', feature: 'N \\/ 3' },
    { comment: 'a \\{key\\}', feature: 'a {key}' },
    { comment: 'C:\\temp', feature: 'C:\\temp' }
  ])(
    'gen-report finds the step with and without the backslash',
    async ({ comment, feature }) => {
      //@Given the step <comment> in the tests and <feature> in the feature file
      write(TESTS, getTests(comment));
      write(FEATURE, getFeature(feature));

      //@When calling gen-report
      const { status, output } = run('gen-report');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'both forms of a step with examples',
    async () => {
      //@Given two scenarios with the same step, one with "<total> \/ 3" and one with "<total> / 3"
      const getOutline = (name: string) =>
        `Scenario Outline: ${name}\n  Given <total> / 3\n\nExamples:\n| total |\n| 9 |\n| 8 |\n`;
      const getEach = (name: string, step: string) => `
  test.each([{ total: 9 }, { total: 8 }])('${name}', ({ total }) => {
    //@Given ${step}
    expect(total % 3).toBe(0);
  });
`;
      write(FEATURE, `Feature: share\n\n${getOutline('one')}\n${getOutline('two')}`);
      write(
        TESTS,
        `import { describe, test, expect } from '@jest/globals';
describe('share', () => {${getEach('one', '<total> \\/ 3')}${getEach('two', '<total> / 3')}});
`
      );

      //@When calling gen-report
      const { output } = run('gen-report');

      //@Then no step is ambiguous
      expect(output).not.toContain('ambiguous');

      //@And each example has its own result
      expect(output).toContain('4 scenarios (2 failed, 2 passed)');
    },
    TIMEOUT
  );

  test('gen-doc writes the step without the backslash', async () => {
    //@Given a test with the step "N \/ 3"
    write(TESTS, getTests('N \\/ 3'));

    //@When calling gen-doc
    run('gen-doc');

    //@Then the feature file has the step "N / 3"
    expect(read(FEATURE)).toMatch(/^ *Given N \/ 3$/m);
  });

  test('gen-test reuses the step', async () => {
    //@Given a test with the step "N \/ 3" and a feature file with "N / 3"
    write(TESTS, getTests('N \\/ 3'));
    write(FEATURE, getFeature('N / 3'));

    //@When calling gen-test
    run('gen-test', `pathGherkinInput=${FEATURE}`, 'pathOutput=./out.test.ts');

    //@Then the code of the step is reused
    expect(read('out.test.ts')).toContain('const share = 9 / 3;');

    //@And no step is generated as TODO
    expect(read('out.test.ts')).not.toContain('TODO');
  });

  test('gen-comments writes the step without the backslash', async () => {
    //@Given a test with the step "N \/ 3" and a test with the same code without comments
    write(TESTS, getTests('N \\/ 3', `\n  test('again', () => {\n    const share = 9 / 3;\n  });\n`));

    //@When calling gen-comments
    run('gen-comments', `pathTestsInput=${TESTS}`, 'pathOutput=./out.test.ts');

    //@Then the code gets the comment "N / 3"
    expect(read('out.test.ts').split(`test('again'`)[1]).toContain('//@Given N / 3\n');
  });
});
