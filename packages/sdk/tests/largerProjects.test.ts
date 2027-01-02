import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const IMPORTS = `import { describe, test, expect } from '@jest/globals';\n`;
const TRANSFORM = `{ transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };\n`;

describe('Tests of larger projects', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'larger-'));
    write('package.json', '{}');
    write('jest.config.js', `module.exports = ${TRANSFORM}`);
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

  function run(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, 'bin/jbgen.js'), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  /** Replaces the tests by the ones that jbgen testfile generates from them. */
  function regenerate() {
    const { status } = run(
      'testfile',
      'pathGherkinInput=./docs/features/post.feature',
      'pathOutput=./out.test.ts'
    );
    expect(status).toBe(0);
    const generated = read('out.test.ts');
    write('tests/post.test.ts', generated);
    return generated;
  }

  function writeCards(cell: string, code: string) {
    write(
      'docs/features/post.feature',
      `Feature: post

Scenario Outline: states
  Given a card is <state> to <person>

Examples:
| state | person |
| ${cell} | "Bob" |
| "sent" | "Bob" |

Scenario Outline: address
  Given a card is addressed to <person>

Examples:
| person |
| "Bob" |
| "Eve" |
`
    );
    // "sent" and "Eve" fail.
    write(
      'tests/post.test.ts',
      `${IMPORTS}const addressed = 'x';
describe('post', () => {
  test.each([
    { state: ${code}, person: 'Bob' },
    { state: 'sent', person: 'Bob' }
  ])('states', ({ state, person }) => {
    //@Given a card is <state> to <person>
    expect(state).not.toBe('sent');
  });

  test.each([{ person: 'Bob' }, { person: 'Eve' }])('address', ({ person }) => {
    //@Given a card is addressed to <person>
    expect(person).toBe('Bob');
  });
});
`
    );
  }

  test(
    'package with ES modules',
    async () => {
      //@Given a package.json with "type": "module", and tests with import
      write('package.json', '{ "type": "module" }');
      write('jest.config.js', `export default ${TRANSFORM}`);
      write('docs/features/post.feature', 'Feature: post\n\nScenario: send\n  Given a card\n');
      write(
        'tests/post.test.ts',
        `${IMPORTS}
describe('post', () => {
  test('send', () => {
    //@Given a card
    expect(1).toBe(1);
  });
});
`
      );

      //@When calling jbgen report
      const { status, output } = run('report');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([{ cell: '"addressed"' }, { cell: 'addressed' }])(
    'example with the same text as another step',
    async ({ cell }) => {
      //@Given an example <cell> for "a card is <state> to <person>", and another scenario with the step "a card is addressed to <person>"
      writeCards(cell, cell);

      //@When calling jbgen report
      const { output } = run('report');

      //@Then no step is ambiguous
      expect(output).not.toContain('ambiguous');

      //@And each example of both scenarios has its own result
      expect(output).toContain('4 scenarios (2 failed, 2 passed)');
      expect(output).toMatch(/✖ Given a card is "sent" to "Bob"/);
      expect(output).toMatch(/✖ Given a card is addressed to "Eve"/);
    },
    TIMEOUT
  );

  test(
    'text without quotes that is the same as another step',
    async () => {
      //@Given the cell addressed without quotes in the feature file, and with quotes in the tests
      writeCards('addressed', `'addressed'`);

      //@When calling jbgen report
      const { output } = run('report');

      //@Then a message says that the cell needs quotes
      expect(output).toContain('The cell addressed of the feature file has no quotes');

      //@And only its scenario is reported as failed
      expect(output.match(/has no quotes/g)).toHaveLength(1);
      expect(output).toContain('4 scenarios (3 failed, 1 passed)');
    },
    TIMEOUT
  );

  test(
    'last step comment without code',
    async () => {
      //@Given a test with code that ends with a step comment, and a plain comment under it
      write(
        'docs/features/post.feature',
        'Feature: post\n\nScenario: send\n  Given a card\n  Then it is sent\n'
      );
      write(
        'tests/post.test.ts',
        `${IMPORTS}
const cards = 1;
describe('post', () => {
  test('send', () => {
    //@Given a card
    if (cards < 1) throw new Error(); // no card

    //@Then it is sent
    // The post office checks this.
  });
});
`
      );

      //@When calling jbgen report, jbgen doc and jbgen testfile
      const { status, output } = run('report');
      expect(run('doc', 'pathOutput=./out.feature').status).toBe(0);
      const generated = regenerate();

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);

      //@And the feature file has the step
      expect(read('out.feature')).toMatch(/^ *Then it is sent$/m);

      //@And the generated tests keep both comments and have no TODO
      expect(generated).toMatch(/\/\/@Then it is sent\s+\/\/ The post office checks this\./);
      expect(generated.match(/\/\/@Then it is sent/g)).toHaveLength(1);
      expect(generated.match(/\/\/ no card/g)).toHaveLength(1);
      expect(generated).not.toContain('TODO');
    },
    TIMEOUT
  );

  test(
    'test with step comments and no code at all',
    async () => {
      //@Given a test that has only step comments and a plain comment
      write(
        'docs/features/post.feature',
        'Feature: post\n\nScenario: send\n  Given a card\n  Then it is sent\n'
      );
      write(
        'tests/post.test.ts',
        `${IMPORTS}
describe('post', () => {
  test('send', () => {
    //@Given a card
    // Ask the post office.
    //@Then it is sent
  });
});
`
      );

      //@When calling jbgen report and jbgen testfile
      const { status, output } = run('report');
      const generated = regenerate();

      //@Then the scenario is reported as pending, without an error code
      expect(output).toContain('1 scenario (1 pending)');
      expect(status).toBe(0);

      //@And the generated tests keep the comments, and have a TODO for each step
      expect(generated).toMatch(/\/\/@Given a card\s+\/\/ Ask the post office\.\s+\/\/ TODO/);
      expect(generated).toMatch(/\/\/@Then it is sent\s+\/\/ TODO/);
      expect(generated.match(/return ["']pending["']/g)).toHaveLength(2);

      //@And the scenario is still reported as pending with the generated tests
      expect(run('report').output).toContain('1 scenario (1 pending)');
    },
    TIMEOUT
  );

  test(
    'step that only another scenario has, without code',
    async () => {
      //@Given a new scenario with a step that has no code in the test of another scenario
      write(
        'docs/features/post.feature',
        'Feature: post\n\nScenario: send\n  Given a card\n  Then it is sent\n\nScenario: again\n  Then it is sent\n'
      );
      write(
        'tests/post.test.ts',
        `${IMPORTS}
describe('post', () => {
  test('send', () => {
    //@Given a card
    expect(1).toBe(1);
    //@Then it is sent
  });
});
`
      );

      //@When calling jbgen testfile
      const generated = regenerate();

      //@Then the new test has a TODO for the step
      expect(generated).not.toContain('FOUND');
      expect(generated.match(/TODO/g)).toHaveLength(1);
    },
    TIMEOUT
  );

  test(
    'if block before the next step',
    async () => {
      //@Given a test with an if block that ends with throw before the next step
      write(
        'docs/features/post.feature',
        'Feature: post\n\nScenario: send\n  Given a card\n  Then it is sent\n'
      );
      write(
        'tests/post.test.ts',
        `${IMPORTS}
describe('post', () => {
  test('send', () => {
    //@Given a card
    const cards = 1;
    if (cards < 1) {
      throw new Error('no card');
    }

    //@Then it is sent
    expect(cards).toBe(1);
  });
});
`
      );

      //@When calling jbgen testfile
      const generated = regenerate();

      //@Then the generated tests have the throw only once
      expect(generated.match(/throw new Error/g)).toHaveLength(1);

      //@And they still pass
      expect(run('report').output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test(
    'steps in an if block',
    async () => {
      //@Given a test with a step comment in an if block
      write(
        'docs/features/post.feature',
        'Feature: post\n\nScenario: send\n  Given a card\n  When it is sent\n  Then it is gone\n'
      );
      write(
        'tests/post.test.ts',
        `${IMPORTS}
describe('post', () => {
  test('send', () => {
    //@Given a card
    let cards = 1;
    if (cards > 0) {
      //@When it is sent
      cards -= 1; // one less
    }
    const left = cards;

    //@Then it is gone
    expect(left).toBe(0);
  });
});
`
      );

      //@When calling jbgen testfile
      const generated = regenerate();

      //@Then the generated tests have the code of the step only once
      expect(generated.match(/cards -= 1/g)).toHaveLength(1);
      expect(generated.match(/one less/g)).toHaveLength(1);
      expect(generated.match(/const left/g)).toHaveLength(1);

      //@And they still pass
      expect(run('report').output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );
});
