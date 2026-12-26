import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const FEATURE = './docs/features/cart.feature';
const TESTS = './tests/cart.test.ts';

function getFeature(keyword: string) {
  return `Feature: cart

Scenario: checkout
  Given a cart
  ${keyword} a coupon
  Then the price is lower
  ${keyword} the coupon is used
`;
}

function getTests(keyword: string, used = true) {
  return `import { describe, test, expect } from '@jest/globals';

describe('cart', () => {
  test('checkout', () => {
    //@Given a cart
    const cart = { price: 10 };

    //@${keyword} a coupon
    const coupon = { used: ${used} };

    //@Then the price is lower
    expect(cart.price).toBe(10);

    //@${keyword} the coupon is used
    expect(coupon.used).toBe(true);
  });
});
`;
}

describe('Step comments with And and But', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'and-'));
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

  function genReport() {
    return run('gen-report', `pathTestsInput=${TESTS}`, `pathFeatureInput=${FEATURE}`);
  }

  test.each([{ keyword: 'And' }, { keyword: 'But' }, { keyword: '*' }])(
    'gen-report finds the steps of the comments',
    async ({ keyword }) => {
      //@Given a scenario with a <keyword> step, and the same keyword in the comment of the test
      write(FEATURE, getFeature(keyword));
      write(TESTS, getTests(keyword));

      //@When calling gen-report
      const { status, output } = genReport();

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(output).toContain('4 steps (4 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'a step after And fails',
    async () => {
      //@Given a test that fails in the code below an And comment
      write(FEATURE, getFeature('And'));
      write(TESTS, getTests('And', false));

      //@When calling gen-report
      const { status, output } = genReport();

      //@Then only the And step is reported as failed
      expect(output).toContain('4 steps (1 failed, 3 passed)');
      expect(output).toMatch(/✖ And the coupon is used/);

      //@And the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'And is the first comment of a test',
    async () => {
      //@Given a test that starts with an And comment
      write(TESTS, getTests('And').replace('//@Given a cart', '//@And a cart'));

      //@When calling gen-doc
      run('gen-doc', `pathTestsInput=${TESTS}`, 'pathOutput=./out.feature');

      //@Then the step is written as Given
      expect(read('out.feature')).toMatch(/^ *Given a cart$/m);
    },
    TIMEOUT
  );

  test(
    'gen-doc writes the steps',
    async () => {
      //@Given a test with And and But comments below Given and Then
      write(TESTS, getTests('And').replace('//@And the coupon', '//@But the coupon'));

      //@When calling gen-doc and then gen-report with its output
      run('gen-doc', `pathTestsInput=${TESTS}`, `pathOutput=${FEATURE}`);
      const feature = read(FEATURE);
      // gen-doc also writes the assertions as steps, which have no comment in the tests.
      write(FEATURE, feature.replace(/^.*expect\(.*\n?/gm, ''));
      const { output } = genReport();

      //@Then the feature file has the steps with And and But
      expect(feature).toMatch(/^ *And a coupon$/m);
      expect(feature).toMatch(/^ *But the coupon is used$/m);

      //@And the scenario is reported as passed
      expect(output).toContain('4 steps (4 passed)');
    },
    TIMEOUT
  );

  test(
    'gen-test reuses the steps',
    async () => {
      //@Given a test with an And comment and a feature with the same steps
      write(FEATURE, getFeature('And'));
      write(TESTS, getTests('And'));

      //@When calling gen-test
      run('gen-test', `pathGherkinInput=${FEATURE}`, `pathTestsInput=${TESTS}`, 'pathOutput=./out.test.ts');
      const generated = read('out.test.ts');

      //@Then the code below the And comment is kept once
      expect(generated.match(/\/\/@And a coupon/g)).toHaveLength(1);
      expect(generated.match(/const coupon =/g)).toHaveLength(1);

      //@And no step is generated as TODO
      expect(generated).not.toContain('TODO');
    },
    TIMEOUT
  );

  test(
    'gen-comments marks code that matches an And step',
    async () => {
      //@Given a test with an And comment and a test with the same code without comments
      write(
        TESTS,
        getTests('And').replace(
          /\}\);\n$/,
          `
  test('again', () => {
    const coupon = { used: true };
  });
});
`
        )
      );

      //@When calling gen-comments
      run('gen-comments', `pathTestsInput=${TESTS}`, 'pathOutput=./out.test.ts');

      //@Then the code gets the comment of the step
      expect(read('out.test.ts').split(`test('again'`)[1]).toMatch(/\/\/@Given a coupon\s+const coupon/);
    },
    TIMEOUT
  );
});
