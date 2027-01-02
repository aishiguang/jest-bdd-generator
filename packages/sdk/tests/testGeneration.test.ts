/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import * as ts from 'typescript';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import * as prettier from 'prettier/standalone';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** The editor downloads its code from the network. This one only keeps the text. */
jest.mock('@monaco-editor/react', () => {
  const { createElement } = require('react');
  return {
    Editor: ({ value, onChange }) =>
      createElement('textarea', { value, onChange: (event) => onChange?.(event.target.value) })
  };
});

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const TESTS = `import { describe, test, expect } from "@jest/globals";

describe("Numbers", () => {
  test.each([{ num: 1, result: 2 }])("add one", ({ num, result }) => {
    //@Given the number <num>
    expect(typeof num).toBe("number");

    //@Then the result is <result>
    expect(num + 1).toBe(result);
  });
});
`;
const FEATURE = `Feature: Numbers

Scenario Outline: add one
  Given the number <num>
  Then the result is <result>
Examples:
| num | result |
| 1   | 2      |
| 2   | 3      |
`;
const NEW_SCENARIO = `
Scenario Outline: add one to a negative number
  Given the number <num>
  Then the result is <result>
Examples:
| num | result |
| -1  | 0      |
`;

/** The tests that the commands generate, with the titles that the page gives them: the names of the scenarios only. */
function withoutFeatureLinks(code: string): string {
  return code.replace(/ \([^()"]*\.feature:\d+\)"/g, '"');
}

describe('TestGeneration page', () => {
  let cwd = '';
  let element: HTMLElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'generation-'));
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
  });

  afterEach(() => {
    act(() => root.unmount());
    element.remove();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), content);
  }

  /** Compiles the page to ES5, where `[...value]` has the items of arrays only, and not of a `Set` or `Map`. */
  function compilePage() {
    const compilerOptions = {
      target: ts.ScriptTarget.ES5,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true
    };
    const src = path.join(SDK_ROOT, 'src');
    ['.', 'UI', 'api', 'gherkin-to-test', 'jest-to-gherkin', 'transpiler'].forEach((folder) =>
      fs
        .readdirSync(path.join(src, folder))
        .filter((file) => /\.tsx?$/.test(file))
        .forEach((file) => {
          const source = fs.readFileSync(path.join(src, folder, file)).toString();
          const { outputText } = ts.transpileModule(source, { compilerOptions, fileName: file });
          write(path.join('src', folder, file.replace(/tsx?$/, 'js')), outputText);
        })
    );
    return require(path.join(cwd, 'src/UI/TestGeneration.js')).TestGeneration;
  }

  function paste(index: number, text: string) {
    const field = element.querySelectorAll('textarea')[index];
    const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!;
    act(() => {
      set!.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function click(name: string): Promise<string> {
    const button = Array.from(element.querySelectorAll('button')).find((b) => b.textContent === name);
    act(() => button!.click());
    // Formatting the code takes some time.
    while (element.querySelector('[aria-busy="true"]')) {
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    }
    return element.querySelectorAll('textarea')[2].value;
  }

  test.each([
    { button: 'View DEFINED STEPS', text: 'expect(num + 1).toBe(result)' },
    { button: 'Generate comments of test code from DEFINED STEPS', text: '//@Then the result is <result>' },
    { button: 'Generate test code from Gherkin Document and DEFINED STEPS', text: 'num: 2, result: 3' },
    { button: 'Generate Gherkin from DEFINED STEPS', text: '|    num     |  result    |' }
  ])(
    'the buttons on a website',
    async ({ button, text }) => {
      //@Given a website that spreads only arrays, and the page with tests and a feature file
      const props = { testsSource: TESTS, featureSource: FEATURE };
      const page = compilePage();
      act(() => root.render(React.createElement(page, props)));

      //@When clicking <button>
      const result = await click(button);

      //@Then the result has <text>
      expect(result).toContain(text);
    },
    TIMEOUT
  );

  test(
    'pasting an updated feature file',
    async () => {
      //@Given the tests of a developer, and a feature file with new examples and a new scenario
      const feature = FEATURE + NEW_SCENARIO;
      write('tests/numbers.test.ts', TESTS);
      write('docs/features/numbers.feature', feature);

      //@When pasting both into the page, and generating the test code
      const page = compilePage();
      const format = (code: string, options: object) =>
        prettier.format(code, { ...options, plugins: [estree, typescript] });
      act(() => root.render(React.createElement(page, { format })));
      paste(0, TESTS);
      paste(1, feature);
      const result = await click('Generate test code from Gherkin Document and DEFINED STEPS');

      //@Then the result is the same as the one of genTest
      const args = ['pathGherkinInput=./docs/features/numbers.feature', 'pathOutput=./out.test.ts'];
      child_process.spawnSync(process.execPath, [path.join(SDK_ROOT, 'bin/jbgen.js'), 'testfile', ...args], {
        cwd
      });
      const expected = fs.readFileSync(path.join(cwd, 'out.test.ts')).toString();
      expect(expected).toContain('add one to a negative number');
      // The page has no path of the feature file, so its tests have the names of the scenarios only.
      expect(result).toBe(withoutFeatureLinks(expected));
    },
    TIMEOUT
  );
});
