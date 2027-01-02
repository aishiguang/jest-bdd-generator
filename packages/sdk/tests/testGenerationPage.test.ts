/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach, beforeAll, afterAll } from '@jest/globals';
import * as child_process from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import * as estree from 'prettier/plugins/estree';
import * as typescript from 'prettier/plugins/typescript';
import * as prettier from 'prettier/standalone';

// Monaco needs a browser. This has the same properties as the ones that the page uses.
jest.mock('@monaco-editor/react', () => {
  const { createElement, useEffect, useState } = require('react');
  type Props = {
    value?: string;
    onChange?: (value: string) => void;
    onMount?: (editor: { setValue: (value: string) => void }) => void;
  };
  return {
    Editor: ({ value = '', onChange, onMount }: Props) => {
      const [text, setText] = useState(value);
      useEffect(() => setText(value), [value]);
      useEffect(() => onMount?.({ setValue: setText }), []);
      return createElement('textarea', {
        value: text,
        onChange: (event: { target: { value: string } }) => {
          setText(event.target.value);
          onChange?.(event.target.value);
        }
      });
    }
  };
});

const { TestGeneration } = require('jest-bdd-generator/UI/TestGeneration');

const SDK_ROOT = path.join(__dirname, '..');
const DEMO_ROOT = path.join(SDK_ROOT, '../demo');

type Source = { feature: string; tests: string };
type Result = { content: string; messages: string[] };
type Command = 'testfile' | 'doc' | 'comments';

const BUTTONS: Record<Command, string> = {
  testfile: 'Generate test code',
  doc: 'Generate Gherkin',
  comments: 'Generate comments'
};

const FEATURE = `Feature: cart

Scenario: pay a cart
  Given a cart
  Then the total is one

Scenario Outline: count the items
  Given a cart with <items>
  Then the count is <count>
Examples:
  | items | count |
  | "one" | 1     |
`;

const TESTS = `import { describe, test, expect } from '@jest/globals';

describe('cart', () => {
  test('pay a cart', () => {
    //@Given a cart
    const cart = 1;
    //@Then the total is one
    expect(cart).toBe(1);
  });
});
`;

const JSX_TESTS = TESTS.replace(
  'const cart = 1;',
  `const page = <main title="cart">Don't pay</main>;
    const cart = [page].length;`
);

const UNUSUAL: Record<string, Partial<Source>> = {
  'tests with JSX': { tests: JSX_TESTS },
  'tests with JSX and a syntax error': { tests: `${JSX_TESTS}\nconst a = ;\n` },
  'tests with a generic arrow function': {
    tests: TESTS.replace(
      'const cart = 1;',
      'const get = <T>(value: T): T => value;\n    const cart = get(1);'
    )
  },
  'tests with a syntax error': { tests: TESTS.replace('const cart = 1;', 'const cart = ;') },
  'a cell that is not JavaScript': { feature: FEATURE.replace('"one"', 'one item') },
  'a cell with an unknown identifier': { feature: FEATURE.replace('"one"', 'oneItem') },
  'a cell with the name of a browser variable': { feature: FEATURE.replace('"one"', 'status') },
  'a feature that is not Gherkin': { feature: FEATURE.replace('Examples:', 'Exampels:') },
  'a feature file without a Feature': { feature: '# Only a comment\n' },
  'no tests yet': { tests: '' }
};

const PROBLEMS: Record<string, string> = {
  'without a describe block': "test('one', () => {\n  expect(1).toBe(1);\n});\n",
  'with several describe blocks': `${TESTS}${TESTS.replace(/^import.*\n/, '').replace("'cart'", "'shop'")}`,
  'with a syntax error': `${TESTS}\nconst a = ;\n`
};

/** The features with a tests file of the same name in the samples and the demo. */
function getSamples(): Record<string, Source> {
  const read = (file: string): string => fs.readFileSync(file).toString();
  const folders = [path.join(SDK_ROOT, 'tests/samples'), DEMO_ROOT];
  return Object.fromEntries(
    folders.flatMap((folder) =>
      fs.readdirSync(path.join(folder, 'docs/features')).flatMap((file) => {
        const name = path.basename(file, '.feature');
        const tests = path.join(folder, 'tests', `${name}.test.ts`);
        return fs.existsSync(tests)
          ? [[name, { feature: read(path.join(folder, 'docs/features', file)), tests: read(tests) }]]
          : [];
      })
    )
  );
}

/** The function that our website gives to the page. The commands always format the tests. */
const format = (code: string, options: object) =>
  prettier.format(code, { ...options, plugins: [estree, typescript] });

/** Calls the functions of the commands in Node.js, because this file has the global variables of a browser. */
const SCRIPT = `
const fs = require('fs');
const sdk = require('jest-bdd-generator');
const calls = JSON.parse(fs.readFileSync(process.argv[2]));
(async () => {
  const results = [];
  for (const { command, options } of calls) {
    const execute = { testfile: sdk.genTest, doc: sdk.genDoc, comments: sdk.genComments }[command];
    try {
      const [file] = await execute(options);
      results.push({
        content: file.content ?? '',
        messages: [
          ...file.warnings.map((warning) => 'Warning: ' + warning),
          ...(file.reason ? ['Nothing to generate: ' + file.reason] : [])
        ]
      });
    } catch (error) {
      const warnings = (error.failures ?? []).flatMap((failure) => failure.warnings);
      results.push({
        content: '',
        messages: [...warnings.map((warning) => 'Warning: ' + warning), 'Error: ' + error.message]
      });
    }
  }
  fs.writeFileSync(process.argv[3], JSON.stringify(results));
})();
`;

/** The tests that the commands generate, with the titles that the page gives them: the names of the scenarios only. */
function withoutFeatureLinks(code: string): string {
  return code.replace(/ \([^()"]*\.feature:\d+\)"/g, '"');
}

describe('TestGeneration page and the commands', () => {
  let samples: Record<string, Source> = {};
  let sources: Record<string, Source> = {};
  const commandResults = new Map<string, Result>();
  let cwd = '';
  let element: HTMLElement;
  let root: ReturnType<typeof createRoot> | undefined;

  beforeAll(() => {
    samples = getSamples();
    const unusual = Object.entries(UNUSUAL).map(([name, source]) => [
      name,
      { feature: FEATURE, tests: TESTS, ...source }
    ]);
    const problems = Object.entries(PROBLEMS).map(([name, tests]) => [
      `doc ${name}`,
      { feature: FEATURE, tests }
    ]);
    sources = { ...samples, ...Object.fromEntries([...unusual, ...problems]) };
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'page-'));
    fs.mkdirSync(path.join(cwd, 'files'));
    const calls = Object.entries(sources).flatMap(([name, { feature, tests }], i) => {
      const pathGherkinInput = `./files/${i}.feature`;
      const pathTestsInput = `./files/${i}.test.${name.includes('JSX') ? 'tsx' : 'ts'}`;
      fs.writeFileSync(path.join(cwd, pathGherkinInput), feature);
      fs.writeFileSync(path.join(cwd, pathTestsInput), tests);
      return (['testfile', 'doc', 'comments'] as const).map((command) => ({
        name,
        command,
        options: {
          pathTestsInput,
          ...(command === 'testfile' ? { pathGherkinInput } : {}),
          ...(command === 'comments' ? {} : { pathOutput: `./files/${i}.${command}.out` })
        }
      }));
    });
    const [script, input, output] = ['run.js', 'calls.json', 'results.json'].map((f) => path.join(cwd, f));
    fs.writeFileSync(script, SCRIPT);
    fs.writeFileSync(input, JSON.stringify(calls));
    child_process.execFileSync(process.execPath, [script, input, output], { cwd, stdio: 'pipe' });
    const results: Result[] = JSON.parse(fs.readFileSync(output).toString());
    results.forEach((result, i) => commandResults.set(`${calls[i].command} ${calls[i].name}`, result));
  }, 60000);

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
  });

  afterEach(() => {
    act(() => root?.unmount());
    element.remove();
  });

  function render({ feature, tests }: Partial<Source>) {
    act(() =>
      root!.render(
        React.createElement(TestGeneration, { featureSource: feature, testsSource: tests, format })
      )
    );
  }

  function getEditors() {
    const [tests, feature, output] = [...element.querySelectorAll('textarea')];
    return { tests, feature, output };
  }

  function getButton(command: Command) {
    return [...element.querySelectorAll('button')].find((b) => b.textContent!.startsWith(BUTTONS[command]))!;
  }

  function type(editor: HTMLTextAreaElement, value: string) {
    const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!;
    act(() => {
      set!.call(editor, value);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  /** The messages of the commands have paths, and the page has no files. */
  function removeNames(message: string): string {
    return message
      .replace(/files\/\d+\.(feature|test\.tsx?)|(?<=: )(The tests|The feature)(?=:)/, '')
      .replace(/:\s*/g, ':');
  }

  async function generate(command: Command): Promise<Result> {
    await act(async () => {
      getButton(command).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // Formatting takes some time.
    for (let i = 0; i < 200 && element.querySelector('[aria-busy="true"]'); i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
    return {
      content: getEditors().output.value,
      messages: [...element.querySelectorAll('[role="alert"] li')].map((item) => item.textContent!)
    };
  }

  async function expectSameResult(command: Command, name: string) {
    render(sources[name]);
    const page = await generate(command);
    const expected = commandResults.get(`${command} ${name}`)!;
    // The page has no path of the feature file, so its tests have the names of the scenarios only.
    expect(page.content).toBe(withoutFeatureLinks(expected.content));
    expect(page.messages.map(removeNames)).toEqual(expected.messages.map(removeNames));
    return page;
  }

  test.each([
    { button: 'Generate test code', command: 'testfile' },
    { button: 'Generate Gherkin', command: 'doc' },
    { button: 'Generate comments', command: 'comments' }
  ] as const)('the same result as the commands', async ({ command }) => {
    //@Given the features and tests of the samples and the demo
    expect(Object.keys(samples).length).toBeGreaterThan(10);
    for (const name of Object.keys(samples)) {
      //@When clicking <button> on the page
      //@Then the code and the messages are the ones of jbgen <command>
      const { content } = await expectSameResult(command, name);
      expect(content).not.toBe('');
    }
  });

  test.each([
    { input: 'tests with JSX', message: undefined },
    { input: 'tests with JSX and a syntax error', message: 'Expression expected' },
    { input: 'tests with a generic arrow function', message: undefined },
    { input: 'tests with a syntax error', message: 'Expression expected' },
    { input: 'a cell that is not JavaScript', message: 'the example one item is not valid' },
    { input: 'a cell with an unknown identifier', message: 'do not have the identifier oneItem' },
    { input: 'a cell with the name of a browser variable', message: 'do not have the identifier status' },
    { input: 'a feature that is not Gherkin', message: "got 'Exampels:'" },
    { input: 'a feature file without a Feature', message: 'There is no Feature' },
    { input: 'no tests yet', message: undefined }
  ])('the same result for unusual input', async ({ input, message }) => {
    //@Given <input>
    expect(sources[input]).toBeDefined();
    //@When generating the tests on the page and with jbgen testfile
    //@Then both have the same code and the same messages
    const { messages } = await expectSameResult('testfile', input);
    expect(messages.join('\n')).toContain(message ?? '');
    expect(messages).toHaveLength(message ? 1 : 0);
  });

  test('a feature without scenarios', async () => {
    //@Given a feature without scenarios
    render({ feature: 'Feature: cart\n', tests: TESTS });
    //@When generating the tests on the page
    const { content, messages } = await generate('testfile');
    //@Then a message says that there is nothing to generate
    expect(content).toBe('');
    expect(messages).toEqual(['Nothing to generate: The feature has no scenarios.']);
  });

  test.each([
    { problem: 'without a describe block' },
    { problem: 'with several describe blocks' },
    { problem: 'with a syntax error' }
  ])('tests that cannot become a feature file', async ({ problem }) => {
    //@Given tests <problem>
    const name = `doc ${problem}`;
    //@When generating the Gherkin on the page and with jbgen doc
    //@Then both have the same code and the same messages
    const { messages } = await expectSameResult('doc', name);
    expect(messages).toHaveLength(1);
  });

  test('a mistake does not leave the last result', async () => {
    //@Given a result on the page
    render({ feature: FEATURE, tests: TESTS });
    const first = await generate('testfile');
    expect(first.content).toContain('count the items');
    expect(first.messages).toEqual([]);
    //@When pasting a feature with a mistake and generating the tests again
    type(getEditors().feature, FEATURE.replace('"one"', 'one item'));
    const second = await generate('testfile');
    //@Then the page has a message instead of the last result
    expect(second.content).toBe('');
    expect(second.messages).toHaveLength(1);
    //@And the message goes away when the mistake is corrected
    type(getEditors().feature, FEATURE.replace('"one"', '"two"'));
    const third = await generate('testfile');
    expect(third.content).toContain('two');
    expect(third.messages).toEqual([]);
  });

  test('choosing the same file again', async () => {
    //@Given a feature file that was opened on the page
    render({ feature: FEATURE, tests: TESTS });
    const input = element.querySelectorAll<HTMLInputElement>('input[type="file"]')[1];
    // As in browsers, `value` has the name of the file, and choosing the same one again is not a change.
    let chosen = '';
    Object.defineProperty(input, 'value', { get: () => chosen, set: (value: string) => (chosen = value) });
    const choose = async (content: string) => {
      await act(async () => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        input.dispatchEvent(event);
        if (chosen !== 'cart.feature') {
          chosen = 'cart.feature';
          Object.defineProperty(input, 'files', {
            configurable: true,
            value: [{ name: 'cart.feature', text: () => Promise.resolve(content) }]
          });
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    await choose('Feature: first');
    expect(getEditors().feature.value).toBe('Feature: first');
    //@When it is changed on the disk and chosen again
    await choose('Feature: second');
    //@Then the page has the new content
    expect(getEditors().feature.value).toBe('Feature: second');
  });

  test('another example on the same page', () => {
    //@Given a page with a feature and its tests
    render({ feature: FEATURE, tests: TESTS });
    expect(getButton('testfile').disabled).toBe(false);
    //@When the website shows a page without a feature
    render({ tests: TESTS });
    //@Then the feature of the last page is not used any more
    expect(getEditors().feature.value).toBe('');
    expect(getButton('testfile').disabled).toBe(true);
    expect(getButton('doc').disabled).toBe(false);
  });
});
