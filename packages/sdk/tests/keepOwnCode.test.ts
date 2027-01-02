import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const STEPS = ['Given one', 'When two', 'Then three'];
const CODE = ['const a = 1; // my note', 'const b = a + 1;', 'expect(b).toBe(2);'];
/** The code of a test, formatted like the output. */
const BODY = STEPS.map((step, i) => `    //@${step}\n    ${CODE[i]}`).join('\n');
const ADD = `  test("add", async () => {\n${BODY}\n  });`;
const FEATURE = getFeature(getScenario('add'), getScenario('new', ['Given a new step']));

function getScenario(name: string, steps = STEPS) {
  return `Scenario: ${name}\n${steps.map((step) => `  ${step}\n`).join('')}`;
}

function getFeature(...scenarios: string[]) {
  return `Feature: math\n\n${scenarios.join('\n')}`;
}

function getTests(content: string, name = 'math') {
  return `import { describe, test, it, expect, beforeEach } from "@jest/globals";\n\ndescribe("${name}", () => {\n${content}\n});\n`;
}

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

describe('jbgen testfile keeps the code that people wrote', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'keep-'));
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
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), content);
  }

  function run(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, 'bin/jbgen.js'), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  /** Replaces the tests by the output of jbgen testfile, and returns it. */
  function generate(feature?: string, tests?: string): string {
    if (feature !== undefined) {
      write('docs/features/math.feature', feature);
    }
    if (tests !== undefined) {
      write('tests/math.test.ts', tests);
    }
    const { status, output } = run(
      'testfile',
      'pathGherkinInput=./docs/features/math.feature',
      'pathOutput=./tests/math.test.ts'
    );
    expect({ status, output }).toEqual({ status: 0, output: expect.not.stringContaining('Error') });
    return fs.readFileSync(path.join(cwd, 'tests/math.test.ts')).toString();
  }

  test.each([{ position: 'first' }, { position: 'middle' }, { position: 'last' }])(
    'step that is renamed in the feature',
    async ({ position }) => {
      //@Given a test with code in every step, and a feature where the <position> step has another text
      const index = ['first', 'middle', 'last'].indexOf(position);
      const steps = STEPS.map((step, i) => (i === index ? `${step} renamed` : step));

      //@When calling jbgen testfile, and again with its output as the tests
      const first = generate(getFeature(getScenario('add', steps)), getTests(ADD));
      const second = generate();

      //@Then the code of the old step stays in place under its old comment, once
      const lines = first.split('\n').map((line) => line.trim());
      const oldLine = lines.indexOf(`//@${STEPS[index]}`);
      expect(lines[oldLine + 1]).toBe(CODE[index]);
      [...CODE, ...STEPS.map((step) => `//@${step}\n`)].forEach((part) =>
        expect([part, count(first, part)]).toEqual([part, 1])
      );

      //@And the new step has a TODO right after it
      const newLines = lines.slice(oldLine + 2).filter((line) => line !== '');
      expect(newLines.slice(0, 3)).toEqual([
        `//@${STEPS[index]} renamed`,
        '// TODO: implement assertions here;',
        'return "pending";'
      ]);

      //@And the output of the second call is the same as the first
      expect(second).toBe(first);
    },
    TIMEOUT
  );

  test(
    'step that is removed from the feature',
    async () => {
      //@Given a test with code in every step, and a feature without one of the steps
      const feature = getFeature(getScenario('add', [STEPS[0], STEPS[2]]));

      //@When calling jbgen testfile
      const output = generate(feature, getTests(ADD));

      //@Then the test is not changed
      expect(output).toBe(getTests(ADD));
    },
    TIMEOUT
  );

  test(
    'template of a renamed step',
    async () => {
      //@Given a step that only has the TODO of jbgen testfile, and is renamed in the feature
      generate(getFeature(getScenario('add', [...STEPS, 'Then new'])), getTests(ADD));

      //@When calling jbgen testfile
      const output = generate(getFeature(getScenario('add', [...STEPS, 'Then newer'])));

      //@Then only the new step has a TODO
      expect(output).not.toContain('//@Then new\n');
      expect(count(output, '//@Then newer\n')).toBe(1);
      expect(count(output, 'TODO')).toBe(1);
      CODE.forEach((part) => expect([part, count(output, part)]).toEqual([part, 1]));
    },
    TIMEOUT
  );

  test(
    'same step twice with other code',
    async () => {
      //@Given a test and a feature with the same step twice, and other code in each
      const tests = getTests(`${ADD.slice(0, -6)}\n    //@Given one\n    expect(a).toBe(1);\n  });`);
      const feature = getFeature(getScenario('add', [...STEPS, 'Given one']));

      //@When calling jbgen testfile
      const output = generate(feature, tests);

      //@Then the test is not changed
      expect(output).toBe(tests);
    },
    TIMEOUT
  );

  const EXTRA_TEST = `  test("extra", () => {\n    //@Given an extra step\n    expect(1).toBe(1);\n  });`;
  const EACH = `  test.each([\n    // one row\n    { a: 1, b: "x" },\n    { a: 20, b: "y" }\n  ])("rows", ({ a }: { a: number }) => {\n    //@Given a number <a>\n    expect(a).toBe(a);\n  });`;
  const ROWS = (name: string) =>
    `Scenario Outline: ${name}\n  Given a number <a>\n\nExamples:\n| a | b |\n| 1 | "x" |\n| 20 | "y" |\n`;
  const NEW = getScenario('new', ['Given a new step']);

  const OWN_CODE: Record<string, { feature?: string; tests: string }> = {
    'a test that is not in the feature': { tests: getTests(`${EXTRA_TEST}\n${ADD}\n${EXTRA_TEST}`) },
    'a scenario that is renamed': {
      feature: getFeature(NEW),
      tests: getTests(ADD)
    },
    'hooks, variables and functions': {
      tests: getTests(
        `  let count = 0;\n  beforeEach(() => {\n    count++;\n  });\n${ADD}\n\n  function helper() {\n    return count;\n  }\n  const last = helper();`
      )
    },
    'comments between the tests': {
      tests: getTests(
        `  // before\n\n  /** about add */\n${ADD} // behind\n  // after\n${EXTRA_TEST}\n  // the end`
      )
    },
    'blocks in the describe block': {
      tests: getTests(
        `  describe("inner", () => {\n    beforeEach(() => {});\n${ADD}\n${EXTRA_TEST}\n  });\n  describe("other", () => {\n${EXTRA_TEST}\n  });`
      )
    },
    'another describe block': {
      tests: `${getTests(ADD)}\ndescribe("other", () => {\n${EXTRA_TEST}\n});\n`
    },
    'a timeout and other test functions': {
      feature: getFeature(getScenario('add'), getScenario('skipped', ['Given one']), NEW),
      tests: getTests(
        `  it("add", async () => {\n${BODY}\n  }, 9000);\n  test.skip("skipped", function () {\n    //@Given one\n    expect(1).toBe(1);\n  });`
      )
    },
    'a test without braces': {
      feature: getFeature(getScenario('add'), getScenario('short', ['Given one']), NEW),
      tests: getTests(`${ADD}\n  test("short", () => expect(1).toBe(1));`)
    },
    'a test with a reference to a function': {
      feature: getFeature(getScenario('add'), getScenario('reference', ['Given one']), NEW),
      tests: `const check = () => {};\n${getTests(`${ADD}\n  test("reference", check);`)}`
    },
    'examples that are the same': {
      feature: getFeature(getScenario('add'), ROWS('rows'), NEW),
      tests: getTests(`${ADD}\n${EACH}`)
    },
    'examples that the feature does not have': {
      feature: getFeature(getScenario('add'), getScenario('rows', ['Given a number <a>']), NEW),
      tests: getTests(`${ADD}\n${EACH}`)
    },
    'a title with $a': {
      feature: getFeature(getScenario('add'), ROWS('row <a>'), NEW),
      tests: getTests(`${ADD}\n${EACH.replace('"rows"', '"row $a"')}`)
    },
    'the same title twice': {
      tests: getTests(`${ADD}\n${ADD.replace('b).toBe(2)', 'b).not.toBe(3)')}`)
    },
    'a feature with another name': { tests: getTests(ADD) }
  };

  test.each([
    { code: 'a test that is not in the feature' },
    { code: 'a scenario that is renamed' },
    { code: 'hooks, variables and functions' },
    { code: 'comments between the tests' },
    { code: 'blocks in the describe block' },
    { code: 'another describe block' },
    { code: 'a timeout and other test functions' },
    { code: 'a test without braces' },
    { code: 'a test with a reference to a function' },
    { code: 'examples that are the same' },
    { code: 'examples that the feature does not have' },
    { code: 'a title with $a' },
    { code: 'the same title twice' },
    { code: 'a feature with another name' }
  ])(
    'code that the feature does not have',
    async ({ code }) => {
      //@Given tests with <code>, and a feature with one more scenario
      const { feature = FEATURE, tests } = OWN_CODE[code];
      const isRenamed = code === 'a feature with another name';

      //@When calling jbgen testfile, and again with its output as the tests
      const first = generate(isRenamed ? feature.replace('Feature: math', 'Feature: maths') : feature, tests);
      const second = generate();

      //@Then all the lines of the tests stay, in the same order
      let position = 0;
      const ownParts = (isRenamed ? tests.replace('"math"', '"maths"') : tests)
        .replace('"short", () => expect(1).toBe(1));', '"short", async () => {\nawait expect(1).toBe(1);')
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '');
      ownParts.forEach((line) => {
        const found = first.indexOf(line, position);
        expect([line, found >= 0]).toEqual([line, true]);
        position = found + line.length;
      });

      //@And the new scenario is added once
      expect(count(first, 'test("new (docs/features/math.feature:')).toBe(1);

      //@And the output of the second call is the same as the first
      expect(second).toBe(first);
      expect(run('report').output).toMatch(/\d pending/);
    },
    TIMEOUT
  );

  test(
    'place of new scenarios',
    async () => {
      //@Given a feature with new scenarios before, between and after the ones of the tests
      const names = ['before', 'add', 'between', 'extra', 'after', 'later'];
      const feature = getFeature(...names.map((name) => getScenario(name, ['Given a step'])));

      //@When calling jbgen testfile
      const output = generate(feature, getTests(`${ADD}\n${EXTRA_TEST}`));

      //@Then the tests have the order of the feature
      expect([...output.matchAll(/test\("(\w+)[" ]/g)].map(([, name]) => name)).toEqual(names);
    },
    TIMEOUT
  );

  test(
    'renamed step in a report',
    async () => {
      //@Given a test with a renamed step, after calling jbgen testfile
      const output = generate(
        getFeature(getScenario('add', [STEPS[0], 'When renamed', STEPS[2]])),
        getTests(ADD)
      );

      //@When calling jbgen report
      const before = run('report').output;

      //@Then the new step is pending, and the scenario is not reported as passed
      expect(before).toContain('1 scenario (1 pending)');

      //@When the code is moved to the new step
      write(
        'tests/math.test.ts',
        output
          .replace(/ *\/\/@When renamed\n.*TODO.*\n.*return "pending";\n/, '')
          .replace('//@When two', '//@When renamed')
      );

      //@Then the scenario is reported as passed
      expect(run('report').output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );
});
