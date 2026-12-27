/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import * as ts from 'typescript';
import * as prettier from 'prettier/standalone';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** The editor downloads its code from the network. This one only keeps the text. */
jest.mock('@monaco-editor/react', () => {
  const { createElement, useEffect, useState } = require('react');
  return {
    Editor: ({ value = '', onChange, onMount }) => {
      const [text, setText] = useState(value);
      useEffect(() => setText(value), [value]);
      useEffect(() => onMount?.({ setValue: setText }), []);
      return createElement('textarea', { value: text, onChange: (event) => onChange?.(event.target.value) });
    }
  };
});

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const TESTS = `import { describe, test, expect } from '@jest/globals';

describe('Numbers', () => {
  test.each([{ num: 1, result: 2 }])('add one', ({ num, result }) => {
    //@Given the number <num>
    expect(typeof num).toBe('number');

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

Scenario: a new one
  Given nothing
`;

/** The packages that a file of the package imports, also through its other files. */
function getPackages(file: string, visited = new Set<string>()): string[] {
  if (visited.has(file)) {
    return [];
  }
  visited.add(file);
  const { importedFiles } = ts.preProcessFile(fs.readFileSync(file).toString(), true, true);
  return importedFiles.flatMap(({ fileName }) => {
    if (!fileName.startsWith('.')) {
      return [fileName.match(/^(@[^/]+\/)?[^/]+/)![0]];
    }
    const target = path.join(path.dirname(file), fileName);
    const found = [`${target}.js`, path.join(target, 'index.js')].find((name) => fs.existsSync(name));
    return getPackages(found!, visited);
  });
}

describe('updating from 0.3', () => {
  let cwd = '';
  let element: HTMLElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'update-'));
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
  });

  afterEach(() => {
    act(() => root.unmount());
    element.remove();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  /** Compiles the package to ES5, where `[...value]` has the items of arrays only, and not of a `Set` or `Map`. */
  function compilePages(folder: string) {
    fs.readdirSync(folder, { withFileTypes: true }).forEach((entry) => {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        compilePages(file);
      } else if (/\.tsx?$/.test(entry.name)) {
        const target = path.join(cwd, path.relative(SDK_ROOT, file)).replace(/tsx?$/, 'js');
        const { outputText } = ts.transpileModule(fs.readFileSync(file).toString(), {
          compilerOptions: {
            target: ts.ScriptTarget.ES5,
            module: ts.ModuleKind.CommonJS,
            jsx: ts.JsxEmit.React,
            esModuleInterop: true
          },
          fileName: file
        });
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, outputText);
      }
    });
  }

  function clickText(selector: string, text: string) {
    const target = Array.from(element.querySelectorAll<HTMLElement>(selector)).find((item) =>
      item.textContent!.includes(text)
    );
    return act(async () => {
      target!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  test.each([
    {
      entry: 'UI/TestGeneration',
      packages:
        '@cucumber/gherkin, @cucumber/messages, @monaco-editor/react, react, styled-components, typescript'
    },
    {
      entry: 'UI/TestStory',
      packages:
        '@cucumber/gherkin, @cucumber/messages, @monaco-editor/react, react, styled-components, typescript'
    },
    { entry: 'UI/TestOracle', packages: 'pako, react, styled-components' }
  ])('the web UI needs no other packages than before', ({ entry, packages }) => {
    //@Given a website that has only the packages that <entry> of 0.3.1 imports
    const available = packages.split(', ');
    ['es', 'lib'].forEach((format) => {
      //@When following the imports of <entry>
      const imported = getPackages(path.join(SDK_ROOT, 'dist', format, `${entry}.js`));
      //@Then all of its packages are <packages>
      expect(Array.from(new Set(imported)).sort()).toEqual(available);
    });
  });

  test(
    'the web UI of websites that spread only arrays',
    async () => {
      //@Given a website that spreads only arrays, with the pages TestStory and TestOracle
      compilePages(path.join(SDK_ROOT, 'src'));
      const { TestStory } = require(path.join(cwd, 'src/UI/TestStory.js'));
      const { TestOracle } = require(path.join(cwd, 'src/UI/TestOracle.js'));
      const oracle = {
        defaultCols: [{ method: 'floor' }, { method: 'ceil' }],
        defaultRows: [{ num: 1.5 }],
        colSelections: { num: 0, method: ['floor', 'ceil'] },
        execute: async ({ num, method }) => `result ${Math[method](num)}`
      };
      act(() =>
        root.render(
          React.createElement(
            'main',
            {},
            React.createElement(TestStory, { testsSource: TESTS, featureSource: FEATURE }),
            React.createElement(TestOracle, oracle)
          )
        )
      );

      //@When clicking a step of the story, and running the oracle
      await clickText('p', 'the result is <result>');
      await clickText('button', 'run');

      //@Then the story shows the code of the step
      expect(element.querySelector('textarea')!.value).toContain('expect(num + 1).toBe(result);');
      //@And the oracle shows its results
      expect(element.textContent).toContain('result 1');
      expect(element.textContent).toContain('result 2');
    },
    TIMEOUT
  );

  test('TestGeneration formats the tests only if the website can', async () => {
    //@Given TestGeneration on a website with and without a function to format code
    const { TestGeneration } = require('jest-bdd-generator/UI/TestGeneration');
    const format = (code: string, options: object) =>
      prettier.format(code, { ...options, plugins: [estree, typescript] });
    const generate = async (props: object): Promise<string> => {
      act(() =>
        root.render(
          React.createElement(TestGeneration, { testsSource: TESTS, featureSource: FEATURE, ...props })
        )
      );
      await clickText('button', 'Generate test code');
      while (element.querySelector('[aria-busy="true"]')) {
        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
      }
      return element.querySelectorAll('textarea')[2].value;
    };

    //@When generating the test code on both
    const formatted = await generate({ format });
    const plain = await generate({ format: undefined });

    //@Then only the function of the website formats it
    expect(formatted).toContain('from "@jest/globals"');
    expect(plain).toContain("from '@jest/globals'");
    //@And both have the same code
    expect(plain).toContain('a new one');
    expect(await format(plain, { parser: 'typescript' })).toBe(formatted);
  });

  test.each([
    { code: 'true', value: 'true', cell: 'true' },
    { code: 'false', value: 'false', cell: 'false' },
    { code: 'null', value: 'null', cell: 'null' },
    { code: "'true'", value: 'true', cell: '"true"' },
    { code: 'visitor', value: 'visitor', cell: 'visitor' },
    { code: '-1.5', value: -1.5, cell: '-1.5' }
  ])('the examples of the exported classes keep their values', ({ code, value, cell }) => {
    //@Given tests that have <code> in their examples
    const source = TESTS.replace('num: 1', `num: ${code}`);
    //@When reading the examples with JestToGherkin
    const transpiler = new JestToGherkin();
    transpiler.transpile(source, { fileName: 'a.test.ts' });
    //@Then the value is <value>, as in 0.3.1
    expect(transpiler.steps.find((step) => step.key === 'Scenario')!.examples![0].num).toBe(value);
    //@And the generated feature file has the cell <cell>
    const row = transpiler.outputCode().trimEnd().split('\n').pop()!;
    expect(row.split('|')[1].trim()).toBe(cell);
  });

  test(
    'code that uses the types of 0.3.1',
    () => {
      //@Given TypeScript code that reads the examples as text and numbers, and extends the exported classes
      const file = path.join(cwd, 'use.ts');
      fs.writeFileSync(
        file,
        `import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';
import { TestGeneratorFromSource } from 'jest-bdd-generator/lib/gherkin-to-test';

class Doc extends JestToGherkin {
  outputCode(): string {
    return super.outputCode() + this.steps.length;
  }
}
class Generator extends TestGeneratorFromSource {
  compileKnownStepsFromSource(source: string) {
    return super.compileKnownStepsFromSource(source);
  }
}
export const values: (string | number)[] = new Doc().steps.flatMap(({ examples = [] }) =>
  examples.flatMap((row) => Object.values(row))
);
const generator = new Generator();
export const tests: string | undefined = generator.generateGherkinFromSource(
  generator.compileKnownStepsFromSource(''),
  'Feature: a'
);
`
      );
      //@When compiling it with the types of the package
      const program = ts.createProgram([file], {
        noEmit: true,
        strict: true,
        types: [],
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
        moduleResolution: ts.ModuleResolutionKind.Node16,
        esModuleInterop: true,
        skipLibCheck: true
      });
      //@Then there are no errors
      const errors = ts
        .getPreEmitDiagnostics(program)
        .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));
      expect(errors).toEqual([]);
    },
    TIMEOUT
  );
});
