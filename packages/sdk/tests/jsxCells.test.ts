import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as child_process from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;
const FEATURE_PATH = 'docs/features/page.feature';

describe('React elements in Examples', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'jsx-'));
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.tsx?$': ['ts-jest', {
        diagnostics: false, tsconfig: { jsx: 'react', esModuleInterop: true, isolatedModules: true }
      }] } };\n`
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

  const read = (file: string) => fs.readFileSync(path.join(cwd, file)).toString();

  function run(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, 'bin/jbgen.js'), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}` };
  }

  /** The feature file with one element in each row. The cells are escaped as Gherkin needs it. */
  function writeFeature(...cells: string[]) {
    const rows = cells.map((cell) => `| ${cell.replace(/[\\|]/g, '\\$&')} |`);
    write(
      FEATURE_PATH,
      `Feature: page\n\nScenario Outline: show\n  Given the element <element>\n\nExamples:\n| element |\n${rows.join('\n')}\n`
    );
  }

  /** The tests as Prettier formats them, so that `jbgen testfile` changes nothing but the examples. */
  function getTests(elements: string[], assertion = 'expect(element).toBeTruthy();') {
    return `import { describe, test, expect } from "@jest/globals";
import React from "react";

const Title = ({ text }) => <h1>{text}</h1>;

describe("page", () => {
  test.each([${elements.map((element) => `{ element: ${element} }`).join(', ')}])("show", ({ element }) => {
    //@Given the element <element>
    ${assertion}
  });
});
`;
  }

  function expectValid(source: string) {
    const { diagnostics } = ts.transpileModule(source, {
      fileName: 'page.test.tsx',
      reportDiagnostics: true
    });
    expect(diagnostics).toEqual([]);
  }

  test.each([
    { cell: '<b>one</b>' },
    { cell: '<br />' },
    { cell: '<>one</>' },
    { cell: '<Title text="one" size={2} />' },
    { cell: '<p title="it\'s">it\'s {1 + 1} & more</p>' },
    { cell: '[<b key="1">one</b>, "two"]' },
    { cell: '{"a": <i>1</i>}' }
  ])(
    'elements in the examples',
    async ({ cell }) => {
      //@Given a .test.tsx file, and a feature file with the cell <cell>
      writeFeature(cell);
      write('tests/page.test.tsx', getTests(['<hr />'], 'expect(typeof element).toBe("object");'));

      //@When calling jbgen testfile
      const { status, output } = run('testfile', 'pathOutput=./tests/page.test.tsx');
      expect(output).not.toContain('Warning');
      expect(status).toBe(0);

      //@Then the generated tests have this element, and are valid
      const tests = read('tests/page.test.tsx');
      const removeFormat = (code: string) => code.replace(/["\s]/g, '');
      expect(removeFormat(tests)).toContain(removeFormat(`{ element: ${cell} }`));
      expect(tests).not.toContain('<hr />');
      expectValid(tests);

      //@And jbgen report runs them with this element
      expect(run('report').output).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test.each([{ cell: '<b>one</b>' }, { cell: '[<b key="1">one</b>]' }])(
    'the tests are not a .test.tsx file',
    async ({ cell }) => {
      //@Given a .test.ts file, and a feature file with the cell <cell>
      writeFeature(cell);
      const tests = getTests(['1']).replace(/const Title.*\n/, '');
      write('tests/page.test.ts', tests);

      //@When calling jbgen testfile
      const { status, output } = run('testfile', 'pathOutput=./tests/page.test.ts');

      //@Then the message has the position and the text of the cell, and names .test.tsx
      expect(output).toContain(`${FEATURE_PATH}: (8:3)`);
      expect(output).toContain(cell);
      expect(output).toContain('needs a .test.tsx file');
      expect(read('tests/page.test.ts')).toBe(tests);

      //@And the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { cell: '<b>one' },
    { cell: '<br>' },
    { cell: '<b>one</i>' },
    { cell: '<b>1</b><b>2</b>' },
    { cell: 'hello world' }
  ])(
    'cells that are not valid in a .test.tsx file',
    async ({ cell }) => {
      //@Given a .test.tsx file, and a feature file with the cell <cell>
      writeFeature(cell);
      write('tests/page.test.tsx', getTests(['<hr />']));

      //@When calling jbgen testfile
      const { status, output } = run('testfile');

      //@Then the message has the position and the text of the cell
      expect(output).toContain(`${FEATURE_PATH}: (8:3)`);
      expect(output).toContain(cell);
      expect(output).not.toContain('needs a .test.tsx file');

      //@And the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'no tests yet',
    async () => {
      //@Given a feature file with an element, and no tests file
      writeFeature('<b>one</b>');

      //@When calling jbgen testfile with pathTestsInput=./tests/page.test.tsx
      const { status, output } = run('testfile', 'pathTestsInput=./tests/page.test.tsx');
      expect(output).toMatch(/Generated .*tests\/page\.test\.tsx/);
      expect(status).toBe(0);

      //@Then this file is created with the element
      expect(read('tests/page.test.tsx')).toContain('element: <b>one</b>');
      expectValid(read('tests/page.test.tsx'));
    },
    TIMEOUT
  );

  test(
    'from the tests to the feature file and back',
    async () => {
      //@Given a .test.tsx file with long elements on several lines, where only the last example fails
      const tests = `import { describe, test, expect } from "@jest/globals";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

describe("page", () => {
  test.each([
    {
      element: (
        <p title="first" className="long">
          A long text that Prettier writes on several lines, because it does not
          fit, with a <b>bold</b> word, {1 + 1} numbers and{" "}
          <i title="last">an end</i>
        </p>
      ),
      start: '<p title="first" class="long">A long text that',
      end: 'with a <b>bold</b> word, 2 numbers and <i title="last">an end</i></p>',
    },
    { element: <br />, start: "<br/>", end: "" },
    {
      element: (
        <ul>
          <li>one | two</li>
          <li>three</li>
        </ul>
      ),
      start: "<ul><li>one | two</li><li>",
      end: "four</li></ul>",
    },
  ])("show", ({ element, start, end }) => {
    //@Given the element <element>
    const html = renderToStaticMarkup(element);

    //@Then its HTML starts with <start>
    const isStart = html.startsWith(start);

    //@And it ends with <end>
    expect([isStart, html.endsWith(end)]).toEqual([true, true]);
  });
});
`;
      write('tests/page.test.tsx', tests);

      //@When calling jbgen doc, and jbgen report with its feature file
      expect(run('doc', `pathOutput=./${FEATURE_PATH}`).status).toBe(0);
      const { output } = run('report');

      //@Then only the last example is reported as failed
      expect(output).toContain('3 scenarios (1 failed, 2 passed)');
      expect(output).toMatch(/✖[^\n]*/);
      expect(output.match(/1\) Scenario[^]*/)![0]).toContain('one | two');

      //@When calling jbgen testfile with the same feature file
      const steps = read(FEATURE_PATH).replace(/^.*expect\(.*\n/m, '');
      write(FEATURE_PATH, steps);
      expect(run('testfile', 'pathOutput=./tests/page.test.tsx').status).toBe(0);

      //@Then the tests are not changed
      expect(read('tests/page.test.tsx')).toBe(tests);
    },
    TIMEOUT
  );

  test.each([
    { cell: '<br/>', code: '<br />' },
    { cell: "<b title='x'>one</b>", code: '<b title="x">one</b>' },
    { cell: '<b title={"x"}>one</b>', code: '<b title="x">one</b>' },
    { cell: '<p>Hello <b>you</b></p>', code: '(\n<p>\nHello <b>you</b>\n</p>\n)' },
    { cell: '<p>Hello <b>you</b></p>', code: '(\n<p>\nHello{" "}\n<b>you</b>\n</p>\n)' },
    { cell: '<ul><li>1</li><li>2</li></ul>', code: '(\n<ul>\n<li>1</li>\n<li>2</li>\n</ul>\n)' },
    { cell: "[<b key='1'>one</b>,<br/>]", code: '[\n<b key="1">one</b>,\n<br />,\n]' }
  ])(
    'the same element in another format',
    async ({ cell, code }) => {
      //@Given a feature file with the cell <cell>, and tests with the element <code>
      writeFeature(cell);
      write('tests/page.test.tsx', getTests([code]).replace('test.each([', 'test.each([/* my rows */'));

      //@When calling jbgen report and jbgen testfile
      const report = run('report');
      const { output } = run('testfile');

      //@Then the scenario is reported as passed
      expect(report.output).toContain('1 scenario (1 passed)');

      //@And the tests are not changed
      // New rows don't have this comment.
      expect(output).toContain('/* my rows */');
    },
    TIMEOUT
  );

  test.each([
    { cell: '<b>one</b>', code: '<b>two</b>' },
    { cell: '<b>a b</b>', code: '<b>ab</b>' },
    { cell: '<b> one</b>', code: '<b>one</b>' },
    { cell: '<b>one</b>', code: '<i>one</i>' },
    { cell: '<b title="x">one</b>', code: '<b title="y">one</b>' },
    { cell: '<b title="x">one</b>', code: '<b>one</b>' },
    { cell: '<b>one</b>', code: '"<b>one</b>"' },
    { cell: '"<b>one</b>"', code: '<b>one</b>' }
  ])(
    'another element',
    async ({ cell, code }) => {
      //@Given a feature file with the cell <cell>, and tests with the element <code>
      writeFeature(cell);
      write('tests/page.test.tsx', getTests([code]));

      //@When calling jbgen report
      const { output } = run('report');

      //@Then the scenario is not reported as passed
      expect(output).toMatch(/1 scenario \(1 (failed|undefined)\)/);
    },
    TIMEOUT
  );

  test(
    'an element and its text in the same examples',
    async () => {
      //@Given examples with <b>one</b> and "<b>one</b>", where only the text fails
      writeFeature('<b>one</b>', '"<b>one</b>"');
      write(
        'tests/page.test.tsx',
        getTests(['<b>one</b>', '"<b>one</b>"'], 'expect(typeof element).toBe("object");')
      );

      //@When calling jbgen report
      const { output } = run('report');

      //@Then one scenario is reported as passed and one as failed
      expect(output).toContain('2 scenarios (1 failed, 1 passed)');
      expect(output).toContain('✖ Given the element "<b>one</b>"');
    },
    TIMEOUT
  );

  test(
    'an element on several lines',
    async () => {
      //@Given a test with a text and an element on several lines
      write(
        'tests/page.test.tsx',
        getTests(['(\n  <p>\n    Hello\n    you and{" "}\n    <b>me</b>\n    <i>!</i>\n  </p>\n)'])
      );

      //@When calling jbgen doc
      run('doc', `pathOutput=./${FEATURE_PATH}`);

      //@Then the cell has the same spaces between the words as the page
      expect(read(FEATURE_PATH)).toContain('<p>Hello you and{" "}<b>me</b><i>!</i></p>');
    },
    TIMEOUT
  );
});
