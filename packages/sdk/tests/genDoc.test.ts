import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const FEATURE = './docs/features/cart.feature';
const TESTS = './tests/cart.test.ts';

const TWO_FEATURES = `describe('cart', () => {
  test('one', () => {
    expect(1).toBe(1);
  });
});
describe('shop', () => {
  test('two', () => {
    expect(2).toBe(2);
  });
});
`;

function getTests(assertion: string) {
  return `import { describe, test, expect } from '@jest/globals';

describe('cart', () => {
  test('checkout', () => {
    const cart = { id: 1, items: ['a', 'b'] };
    ${assertion}
  });
});
`;
}

/** Assertions of several lines, by their content. */
const ASSERTIONS: Record<string, string> = {
  'an object': `expect(cart).toEqual({
      id: 1,
      items: [
        'a',
        'b',
      ],
    });`,
  'a chain of calls': `expect(cart.items)
      .toContain('a');`,
  comments: `expect(
      cart.id // The first one
    ).toBe(
      /* one */
      1
    );`,
  'a template string': "expect(`${cart.id}\n  items`).toContain('items');",
  'a function': `expect(() => {
      cart.id
      throw new Error();
    }).toThrow();`
};

describe('gen-doc writes the assertions as steps', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'doc-'));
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

  function genDoc() {
    return run('gen-doc', `pathTestsInput=${TESTS}`, `pathOutput=${FEATURE}`);
  }

  function genReport() {
    return run('gen-report', `pathTestsInput=${TESTS}`, `pathFeatureInput=${FEATURE}`);
  }

  test.each([
    { content: 'an object', step: "expect(cart).toEqual({ id: 1, items: ['a', 'b'] });" },
    { content: 'a chain of calls', step: "expect(cart.items).toContain('a');" },
    { content: 'comments', step: 'expect(cart.id).toBe(1);' },
    { content: 'a template string', step: "expect(`${cart.id}\\n  items`).toContain('items');" },
    { content: 'a function', step: 'expect(() => { cart.id; throw new Error(); }).toThrow();' }
  ])(
    'assertion of several lines',
    async ({ content, step }) => {
      //@Given a test with an assertion of several lines, with <content>
      write(TESTS, getTests(ASSERTIONS[content]));

      //@When calling gen-doc and then gen-report with its output
      genDoc();
      const { status, output } = genReport();

      //@Then the feature file has the assertion in one line, as <step>
      expect(read(FEATURE)).toBe(`\nFeature: cart\n\nScenario: checkout\n  Then ${step}`);

      //@And every scenario of the tests is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { assertion: 'expect(cart.total).toBeNull();' },
    { assertion: 'expect(cart.total).not.toBeUndefined();' }
  ])(
    'assertion without an argument',
    async ({ assertion }) => {
      //@Given a test with <assertion>
      write(TESTS, getTests(assertion).replace('id: 1,', 'id: 1, total: null,'));

      //@When calling gen-doc and then gen-report with its output
      genDoc();
      const { status, output } = genReport();

      //@Then the feature file has the assertion as a step
      expect(read(FEATURE)).toContain(`  Then ${assertion}`);

      //@And every scenario of the tests is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  /** An async test. `load()` resolves to 1. */
  function getAsyncTests(assertions: string) {
    return getTests(`const load = async () => cart.id;\n    ${assertions}`).replace(
      `'checkout', () =>`,
      `'checkout', async () =>`
    );
  }

  test.each([
    { assertion: 'await expect(load()).resolves.toBe(1);' },
    { assertion: 'await expect(load()).resolves.not.toBeNull();' },
    { assertion: 'return expect(load()).resolves.toBe(1);' }
  ])(
    'assertion of a promise',
    async ({ assertion }) => {
      //@Given an async test with <assertion>
      write(TESTS, getAsyncTests(assertion));

      //@When calling gen-doc and then gen-report with its output
      genDoc();
      const { status, output } = genReport();

      //@Then the feature file has the assertion as a step
      expect(read(FEATURE)).toContain(`  Then ${assertion}`);

      //@And every scenario of the tests is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    { assertions: 'await expect(load()).resolves.toBe(1); await expect(load()).resolves.toBe(2);' },
    { assertions: 'expect(cart.id).toBe(1); expect(cart.id).toBe(2);' }
  ])(
    'only one of the assertions fails',
    async ({ assertions }) => {
      //@Given an async test where the second assertion fails, with <assertions>
      const [first, second] = assertions.split(/(?<=;) /);
      write(TESTS, getAsyncTests(`${first}\n    ${second}`));

      //@When calling gen-doc and then gen-report with its output
      genDoc();
      const { status, output } = genReport();

      //@Then only the second assertion is reported as failed
      expect(output).toContain('2 steps (1 failed, 1 passed)');
      expect(output).toContain(`✖ And ${second}`);

      //@And the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'expression of several lines in the examples',
    async () => {
      //@Given an example with an object of several lines and a comment
      write(
        TESTS,
        `import { describe, test, expect } from '@jest/globals';

describe('cart', () => {
  test.each([
    {
      item: {
        id: 1, // The first one
        name: 'a'
      }
    }
  ])('add', ({ item }) => {
    //@Given the item <item>
    const { id } = item;

    //@Then it has a number
    if (id !== 1) throw new Error();
  });
});
`
      );

      //@When calling gen-doc and then gen-report with its output
      genDoc();
      const { status, output } = genReport();

      //@Then the feature file has the object in one line, without the comment
      expect(read(FEATURE)).toMatch(/^\| *\{ id: 1, name: 'a' \} *\|$/m);

      //@And every scenario of the tests is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test('feature file that would not be valid', async () => {
    //@Given a tests file with two features, which Gherkin does not allow, and a written feature file
    write(TESTS, TWO_FEATURES);
    write(FEATURE, 'Feature: written by hand\n');

    //@When calling gen-doc
    const { status, output } = genDoc();

    //@Then the feature file is not overwritten
    expect(read(FEATURE)).toBe('Feature: written by hand\n');

    //@And a short message says that the file has 2 describe() blocks and a feature file can only have one Feature
    expect(output).toMatch(/^Error: tests\/cart\.test\.ts: /);
    expect(output).toContain('has 2 describe() blocks');
    expect(output).toContain('can only have one Feature');
    expect(output.trim().split('\n')).toHaveLength(1);

    //@And the command should exit with an error code
    expect(status).toBe(1);
  });

  test('describe() inside of another one', async () => {
    //@Given a tests file with a describe() inside of another one, and a written feature file
    write(TESTS, TWO_FEATURES.replace('});\n});\ndescribe', '});\ndescribe').concat('});\n'));
    write(FEATURE, 'Feature: written by hand\n');

    //@When calling gen-doc
    const { status, output } = genDoc();

    //@Then the feature file is not overwritten
    expect(read(FEATURE)).toBe('Feature: written by hand\n');

    //@And a short message says that the file has 2 describe() blocks and a feature file can only have one Feature
    expect(output).toMatch(/^Error: tests\/cart\.test\.ts: /);
    expect(output).toContain('has 2 describe() blocks');
    expect(output).toContain('can only have one Feature');
    expect(output.trim().split('\n')).toHaveLength(1);

    //@And the command should exit with an error code
    expect(status).toBe(1);
  });

  test('new feature file that is not valid', async () => {
    //@Given a tests file with two features, which Gherkin does not allow, and no feature file
    write(TESTS, TWO_FEATURES);

    //@When calling gen-doc
    const { status, output } = genDoc();

    //@Then the feature file is written with a warning
    expect(read(FEATURE)).toContain('Feature: shop');
    expect(output).toMatch(/^Warning: .*has 2 describe\(\) blocks/);
    expect(status).toBe(0);
  });
});
