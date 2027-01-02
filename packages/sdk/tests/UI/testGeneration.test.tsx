/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, afterEach } from '@jest/globals';
import React from 'react';
import { TextEncoder } from 'node:util';
import * as ts from 'typescript';
import { TestGeneration } from 'jest-bdd-generator/UI/TestGeneration';
import { chooseFile, click, closePage, open, type, wait } from './browser';

// Monaco needs a browser. This has the properties that the page uses.
jest.mock('@monaco-editor/react', () => {
  const { createElement } = require('react');
  type Props = { value: string; onChange: (value: string) => void };
  return {
    Editor: ({ value, onChange }: Props) =>
      createElement('textarea', {
        value,
        onChange: (event: { target: { value: string } }) => onChange(event.target.value)
      })
  };
});

const BUTTONS = {
  steps: 'View DEFINED STEPS',
  comments: 'Generate comments of test code from DEFINED STEPS',
  tests: 'Generate test code from Gherkin Document and DEFINED STEPS',
  feature: 'Generate Gherkin from DEFINED STEPS'
};

const TESTS = `import { describe, test, expect } from '@jest/globals';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const Greeting = ({ name, children }) => <p title={name}>Hello {name}{children}</p>;

describe('Greeting', () => {
  test.each([{ name: 'Ann', html: '<p title="Ann">Hello Ann<br/></p>' }])('greet', ({ name, html }) => {
    //@Given a greeting for <name>
    const element = (
      <Greeting name={name}>
        <br />
      </Greeting>
    );

    //@Then its HTML is <html>
    expect(renderToStaticMarkup(element)).toBe(html);
  });

  test('no name', () => {
    //@Given a greeting without a <title>
    const element = <Greeting />;

    //@Then its HTML has no title
    expect(renderToStaticMarkup(element)).toBe('<p>Hello </p>');
  });
});
`;

const NEW_NAME = `| "B & C" | "<p title=\\"B &amp; C\\">Hello B &amp; C<br/></p>" |`;
const FEATURE = `Feature: Greeting

Scenario Outline: greet
  Given a greeting for <name>
  Then its HTML is <html>
Examples:
  | name    | html |
  | "Ann"   | "<p title=\\"Ann\\">Hello Ann<br/></p>" |
  ${NEW_NAME}

Scenario: no name
  Given a greeting without a <title>
  Then its HTML has no title
`;

// The server of React needs it, and jsdom doesn't have it.
Object.assign(globalThis, { TextEncoder });

/** Runs the code of a tests file, with the `expect` of this one. */
function runTests(code: string): string[] {
  const { outputText } = ts.transpileModule(code, {
    fileName: 'tests.test.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true }
  });
  const executed: string[] = [];
  const run = (title: string, callback: () => void) => {
    callback();
    executed.push(title);
  };
  const each = (rows: object[]) => (title: string, callback: (row: object) => void) =>
    rows.forEach((row) => run(title, () => callback(row)));
  const globals = {
    describe: (_title: string, callback: () => void) => callback(),
    test: Object.assign(run, { each }),
    expect
  };
  const load = (name: string) => (name === '@jest/globals' ? globals : require(name));
  new Function('require', 'exports', outputText)(load, {});
  return executed;
}

describe('UI/testGeneration', () => {
  let page: HTMLElement;

  afterEach(closePage);

  const getEditors = () => {
    const [tests, feature, result] = [...page.querySelectorAll('textarea')];
    return { tests, feature, result };
  };
  const getButton = (name: keyof typeof BUTTONS) =>
    [...page.querySelectorAll('button')].find((button) => button.textContent === BUTTONS[name])!;
  const getMessages = () => [...page.querySelectorAll('[role="alert"] > li')];

  async function clickAndWait(name: keyof typeof BUTTONS) {
    await click(getButton(name));
    while (page.querySelector('[aria-busy="true"]')) {
      await wait();
    }
  }

  test('the page', () => {
    //@Given a page without tests and without a feature file
    const element = <TestGeneration />;

    //@When it opens
    page = open(element);

    //@Then it has a <textarea> for the tests, one for the feature file and one for the result
    expect([...page.querySelectorAll('textarea')].map(({ value }) => value)).toEqual(['', '', '']);

    //@And it has two <input type="file"> and four <button>, which are all disabled
    expect(page.querySelectorAll('input[type="file"]')).toHaveLength(2);
    expect([...page.querySelectorAll('button:disabled')].map((button) => button.textContent)).toEqual(
      Object.values(BUTTONS)
    );
  });

  test.each([
    { source: 'only tests', buttons: ['steps', 'comments', 'feature'] },
    { source: 'only a feature', buttons: ['tests'] },
    { source: 'both', buttons: ['steps', 'comments', 'tests', 'feature'] }
  ])('the buttons that can be used', ({ source, buttons }) => {
    //@Given a page with <source>
    const element = (
      <TestGeneration
        testsSource={source === 'only a feature' ? undefined : TESTS}
        featureSource={source === 'only tests' ? undefined : FEATURE}
      />
    );

    //@When it opens
    page = open(element);

    //@Then the enabled buttons are <buttons>
    const names = Object.keys(BUTTONS) as (keyof typeof BUTTONS)[];
    expect(names.filter((name) => !getButton(name).disabled)).toEqual(buttons);
  });

  test('the steps of tests with JSX', async () => {
    //@Given the tests of a React component, with JSX
    page = open(<TestGeneration testsSource={TESTS} />);

    //@When clicking "View DEFINED STEPS"
    await clickAndWait('steps');

    //@Then the result has the JSX of each step
    const { value } = getEditors().result;
    expect(value).toContain('<Greeting name={name}>');
    expect(value).toContain('const element = <Greeting />;');

    //@And the page has no message
    expect(getMessages()).toEqual([]);
  });

  test('a feature file from tests with JSX', async () => {
    //@Given the tests of a React component, with JSX
    page = open(<TestGeneration testsSource={TESTS} />);

    //@When clicking "Generate Gherkin from DEFINED STEPS"
    await clickAndWait('feature');

    //@Then the result is a feature file with the steps and the HTML of the examples
    const { value } = getEditors().result;
    expect(getMessages()).toEqual([]);
    expect(value).toContain('Feature: Greeting');
    expect(value).toContain('Given a greeting for <name>');
    expect(value).toContain('Given a greeting without a <title>');
    expect(value).toContain('Hello Ann<br/></p>');
  });

  test('comments for tests with JSX', async () => {
    //@Given a test with step comments, and another test with the same JSX that has none
    const [test] = TESTS.match(/ {2}test\('no name'[^]*?\n {2}\}\);\n/)!;
    const testWithoutComments = test.replace(/^ *\/\/@.*\n/gm, '').replace('no name', 'still no name');
    const testWithOtherJsx = testWithoutComments
      .replace('still no name', 'a name')
      .replace('<Greeting />', '<Greeting name="Ann" />')
      .replace('<p>Hello </p>', '<p title="Ann">Hello Ann</p>');
    const tests = TESTS.replace(test, [test, testWithoutComments, testWithOtherJsx].join('\n'));
    page = open(<TestGeneration testsSource={tests} />);

    //@When clicking "Generate comments of test code from DEFINED STEPS"
    await clickAndWait('comments');

    //@Then the other test has the same comments
    const { value } = getEditors().result;
    const getComments = (code: string) => code.match(/\/\/@(Given|Then) .*/g);
    expect(getMessages()).toEqual([]);
    const [, sameJsx, otherJsx] = value.split(/'still no name'|'a name'/);
    expect(getComments(sameJsx)).toEqual(getComments(test));

    //@And a test with other JSX has none
    expect(getComments(otherJsx)).toBeNull();

    //@And the code is still the same
    const getCode = (code: string) => code.replace(/\/\/[@#] ?.*/g, '').replace(/\s+/g, '');
    expect(getCode(value)).toBe(getCode(tests));
  });

  test('an updated feature file with HTML in its examples', async () => {
    //@Given the tests of a React component, and a feature file with a new example that has HTML
    page = open(<TestGeneration testsSource={TESTS} featureSource={FEATURE} />);

    //@When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    await clickAndWait('tests');

    //@Then the result has the new example and the JSX of the tests
    const { value } = getEditors().result;
    expect(getMessages()).toEqual([]);
    expect(value).toContain('Hello B &amp; C<br/></p>');
    expect(value).toContain('<Greeting name={name}>');

    //@And running the result tests the component with the new example
    expect(runTests(value)).toEqual(['greet', 'greet', 'no name']);
    expect(() => runTests(value.replace('Hello B &amp; C', 'Hello B'))).toThrow('Hello B &amp; C');
  });

  test('a message about HTML without quotes', async () => {
    //@Given a feature file with the cell <b>one, without quotes and without its end
    const feature = FEATURE.replace(NEW_NAME, '| <b>one | "" |');
    page = open(<TestGeneration testsSource={TESTS} featureSource={feature} />);

    //@When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    await clickAndWait('tests');

    //@Then an <li> in the element with the role "alert" names the cell
    expect(getMessages()).toHaveLength(1);
    expect(getMessages()[0].textContent).toContain('<b>one');

    //@And the page has the cell as text, and no <b>
    expect(page.querySelector('b')).toBeNull();

    //@And the result is empty
    expect(getEditors().result.value).toBe('');
  });

  test('a React element in the examples', async () => {
    //@Given the tests of a React component, and a feature file with the cell <b>one</b>, without quotes
    const feature = FEATURE.replace(NEW_NAME, '| <b>one</b> | "" |');
    page = open(<TestGeneration testsSource={TESTS} featureSource={feature} />);

    //@When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    await clickAndWait('tests');

    //@Then the result has the element, and the page has no message
    expect(getEditors().result.value).toContain('name: <b>one</b>');
    expect(getMessages()).toEqual([]);
  });

  test('opening the files', async () => {
    //@Given an empty page
    page = open(<TestGeneration />);

    //@When choosing a .test.tsx file and a .feature file
    const [tests, feature] = [...page.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    await chooseFile(tests, TESTS);
    await chooseFile(feature, FEATURE);

    //@Then the page has the content of both files
    expect(getEditors().tests.value).toBe(TESTS);
    expect(getEditors().feature.value).toBe(FEATURE);

    //@And all the buttons can be used
    expect(page.querySelectorAll('button:disabled')).toHaveLength(0);
  });

  test('changing the result', async () => {
    //@Given a page with a result
    page = open(<TestGeneration testsSource={TESTS} featureSource={FEATURE} />);
    await clickAndWait('tests');
    const { result } = getEditors();
    expect(result.value).not.toBe('');

    //@When typing in the result
    await type(result, '// my own tests');

    //@Then the result has the change
    expect(getEditors().result.value).toBe('// my own tests');

    //@And the tests and the feature file are still the same
    expect(getEditors().tests.value).toBe(TESTS);
    expect(getEditors().feature.value).toBe(FEATURE);
  });
});
