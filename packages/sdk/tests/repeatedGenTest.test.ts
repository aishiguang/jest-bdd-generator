import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const PAY_SCENARIO = 'Scenario: pay a cart\n  Given a cart\n  Then the total is one\n';
const SHARE_SCENARIO = 'Scenario: share the cart\n  Given a cart\n  Then it is not empty\n';
const PAY_TEST = `test('pay a cart', () => {
    //@Given a cart
    const cart = 1;
    //@Then the total is one
    expect(cart).toBe(1);
  });`;

describe('Calling jbgen testfile again on its own output', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'repeated-'));
    write('package.json', '{}');
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    fs.writeFileSync(path.join(cwd, file), content);
  }

  function writeProject(scenarios: string, tests: string) {
    write('found.feature', `Feature: found\n\n${scenarios}`);
    write(
      'found.test.ts',
      `import { describe, test, expect } from '@jest/globals';\n\ndescribe('found', () => {\n  ${tests}\n});\n`
    );
  }

  /** Calls jbgen testfile, and returns the output. */
  function generate(testsFile: string, outputFile: string): string {
    const { status, stderr } = child_process.spawnSync(
      process.execPath,
      [
        path.join(SDK_ROOT, 'bin/jbgen.js'),
        'testfile',
        'pathGherkinInput=./found.feature',
        `pathTestsInput=./${testsFile}`,
        `pathOutput=./${outputFile}`
      ],
      { cwd }
    );
    expect(`${stderr}`).not.toContain('Error');
    expect(status).toBe(0);
    return fs.readFileSync(path.join(cwd, outputFile)).toString();
  }

  function count(text: string, part: string): number {
    return text.split(part).length - 1;
  }

  test.each([
    {
      case: 'a step that another scenario has',
      blocks: 1,
      scenarios: `${PAY_SCENARIO}\n${SHARE_SCENARIO}`,
      tests: PAY_TEST
    },
    {
      case: 'a scenario with only steps of others',
      blocks: 2,
      scenarios: `${PAY_SCENARIO}\nScenario: pay again\n  Given a cart\n  Then the total is one\n`,
      tests: PAY_TEST
    },
    {
      case: 'the same step twice',
      blocks: 2,
      scenarios: `${PAY_SCENARIO}\nScenario: two carts\n  Given a cart\n  And a cart\n  Then it is not empty\n`,
      tests: PAY_TEST
    },
    {
      case: 'a step continued with And',
      blocks: 2,
      scenarios: `${PAY_SCENARIO}\nScenario: share\n  Given a friend\n  And a cart\n  Then it works\n  And the total is one\n`,
      tests: PAY_TEST
    },
    {
      case: 'a comment sign and a tag in the step',
      blocks: 1,
      scenarios:
        'Scenario: one\n  Given a */ <b> $1 (x)\n\nScenario: two\n  Given a */ <b> $1 (x)\n  Then new\n',
      tests: `test('one', () => {\n    //@Given a */ <b> $1 (x)\n    expect(1).toBe(1);\n  });`
    },
    {
      case: 'examples',
      blocks: 1,
      scenarios: `${PAY_SCENARIO}\nScenario Outline: rows\n  Given a cart\n  Then it has <n>\n\nExamples:\n| n |\n| 1 |\n| 2 |\n`,
      tests: PAY_TEST
    },
    {
      case: 'a step that is in the code as an assertion',
      blocks: 0,
      scenarios: `${PAY_SCENARIO}  And expect(cart).toBe(1);\n`,
      tests: PAY_TEST
    }
  ])(
    'the second call changes nothing',
    async ({ blocks, scenarios, tests }) => {
      //@Given a feature and tests with <case>
      writeProject(scenarios, tests);

      //@When calling jbgen testfile, and again with its output as the tests
      const first = generate('found.test.ts', 'first.test.ts');
      const second = generate('first.test.ts', 'second.test.ts');

      //@Then the output of the first call has <blocks> FOUND blocks
      expect(count(first, 'FOUND: @Given') + count(first, 'FOUND: @Then')).toBe(blocks);

      //@And the output of the second call is the same as the first
      expect(second).toBe(first);
    },
    TIMEOUT
  );

  test(
    'own changes in the output stay',
    async () => {
      //@Given the output of jbgen testfile, with own notes around and inside of a FOUND block, and own code under it
      writeProject(`${PAY_SCENARIO}\n${SHARE_SCENARIO}`, PAY_TEST);
      const first = generate('found.test.ts', 'first.test.ts');
      const changed = first
        .replace('    /**\n', '    // note above\n    /**\n* note inside\n')
        .replace('*/\n', '*/\n    // note below\n    const own = 2;\n');
      write('changed.test.ts', changed);

      //@When calling jbgen testfile again
      const second = generate('changed.test.ts', 'second.test.ts');

      //@Then all of them stay, and no FOUND block is added
      ['// note above', '* note inside', '// note below', 'const own = 2;', 'FOUND: @Given'].forEach((part) =>
        expect([part, count(second, part)]).toEqual([part, 1])
      );
    },
    TIMEOUT
  );

  test(
    'test without step comments',
    async () => {
      //@Given a test that only has own notes and code, and a feature with its scenario
      const ownParts = ['// my note', 'const mine = 1;', 'expect(mine).toBe(1);', '// checked', '// the end'];
      writeProject(
        `${PAY_SCENARIO}\n${SHARE_SCENARIO}`,
        `${PAY_TEST}\n  test('share the cart', () => {
    // my note
    const mine = 1;
    expect(mine).toBe(1); // checked
    // the end
  });`
      );

      //@When calling jbgen testfile twice
      const first = generate('found.test.ts', 'first.test.ts');
      const second = generate('first.test.ts', 'second.test.ts');

      //@Then the notes and the code stay in the test, once
      ownParts.forEach((part) => expect([part, count(first, part)]).toEqual([part, 1]));
      expect(second).toBe(first);
    },
    TIMEOUT
  );

  test(
    'step that is written later',
    async () => {
      //@Given the output of jbgen testfile, where the FOUND block is replaced by the step and its code
      writeProject(`${PAY_SCENARIO}\n${SHARE_SCENARIO}`, PAY_TEST);
      const first = generate('found.test.ts', 'first.test.ts');
      write(
        'changed.test.ts',
        first.replace(/\/\*\*[\s\S]*?\n\*\/\n/, '//@Given a cart\n    const cart = 2;\n')
      );

      //@When calling jbgen testfile again
      const second = generate('changed.test.ts', 'second.test.ts');

      //@Then no FOUND block is added
      expect(second).not.toContain('FOUND');
      expect(count(second, 'const cart = 2;')).toBe(1);
    },
    TIMEOUT
  );
});
