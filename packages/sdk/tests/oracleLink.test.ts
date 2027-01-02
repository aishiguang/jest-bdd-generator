/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import * as pako from 'pako';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

const { TestOracle } = require('jest-bdd-generator/UI/TestOracle');

/** Made with version 0.3.1, for the options of `render`. */
const OLD_LINK =
  'eJyLjq5WSq0oKEotLs7Mz1OyqlbKTS3JyE9RslJKTs3MUaqt1cGpIC0nP79ISUcpL78kFcitACqO1cEwL680V8nKUM8Uru7Z1A1P1y7TUUhUqFFIwmYBWIeSZ15aZl5mSSXQgpREsEZDS3MDXQNDIAoxMLACIz0DA4MonGboGukolaRWlAD1GugZGgBNSstJTFeySkvMKU4FOjYWAH7kU+c=';
const NOT_COMPLETE = 'This link is not complete';

type Head = { expression: Record<string, unknown> };

/** The link of a table, as version 0.3.1 made it. */
function createLink(cols: Record<string, unknown>[], rows: Record<string, unknown>[]): string {
  const heads = [cols, rows].map((list) => list.map((expression) => ({ expression })));
  return btoa(String.fromCharCode(...pako.deflate(JSON.stringify(heads))));
}

function readLink(): [Head[], Head[]] {
  const bytes = Uint8Array.from(atob(window.location.hash.slice(1)), (c) => c.charCodeAt(0));
  return JSON.parse(pako.inflate(bytes, { to: 'string' }));
}

/** Changes a field as a person does. */
function type(field: Element, value: string) {
  const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!;
  act(() => {
    set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(element: Element | undefined | null) {
  expect(element).toBeTruthy();
  act(() => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    // Unlike browsers, jsdom follows an `<a>` without `href`, which removes the link of the page.
    event.preventDefault();
    element!.dispatchEvent(event);
  });
}

async function wait(change: () => void) {
  await act(async () => {
    change();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

describe('shared link of the TestOracle page', () => {
  let element: HTMLElement;
  let root: ReturnType<typeof createRoot> | undefined;
  /** The options of each call of the oracle, which has the values with their types. */
  let calls: Record<string, unknown>[] = [];

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    close();
  });

  function close() {
    act(() => root?.unmount());
    root = undefined;
    element?.remove();
  }

  function getPage(props: Record<string, unknown> = {}) {
    return React.createElement(TestOracle, {
      defaultRows: [{ num: 1 }, { num: 2 }],
      defaultCols: [{ method: 'ceil' }, { method: 'floor' }],
      colSelections: { num: 0, method: ['ceil', 'floor', 'round'], date: new Date(), text: '', flag: true },
      execute: async (options: Record<string, unknown>) => {
        calls.push(options);
        return 'result';
      },
      ...props
    });
  }

  function open(link?: string, props: Record<string, unknown> = {}, isStrict = false) {
    close();
    if (link !== undefined) {
      window.history.replaceState(null, '', `#${link}`);
    }
    element = document.body.appendChild(document.createElement('div'));
    root = createRoot(element);
    const page = getPage(props);
    act(() => root!.render(isStrict ? React.createElement(React.StrictMode, null, page) : page));
  }

  const getRows = () => [...element.querySelectorAll('aside > label')].slice(1).map((row) => row.textContent);
  const getCols = () =>
    [...element.querySelectorAll('section section label, article section label')].map(
      (col) => col.textContent
    );
  const getAlert = () => element.querySelector('[role="alert"]')?.textContent ?? '';
  const getHead = (text: string) =>
    [...element.querySelectorAll('article a')].find((a) => a.textContent === text);
  const getButton = (value: string) => element.querySelector(`input[value="${value}"]`);

  async function runOracle() {
    calls = [];
    await wait(() => element.querySelector('button')!.click());
    return calls;
  }

  function paste(target: Element | null, text: string) {
    const event = new Event('paste', { bubbles: true });
    Object.assign(event, { clipboardData: { getData: () => text } });
    act(() => {
      target!.dispatchEvent(event);
    });
  }

  const DEFAULT_ROWS = ['1', '2'];
  const SENT = createLink([{ method: 'round' }], [{ num: 5, note: 'sent??>>~~' }, { num: 6 }]);
  const SENT_ROWS = ['5"sent??>>~~"', '6-empty-'];

  const CHANGES: Record<string, { change: () => void; expected: [unknown[], unknown[]] }> = {
    'typing another value in a row': {
      change: () => {
        click(getHead('1'));
        type(element.querySelector('input[name="num"]')!, '7');
      },
      expected: [
        [{ method: 'ceil' }, { method: 'floor' }],
        [{ num: 7 }, { num: 2 }]
      ]
    },
    'choosing another value in a column': {
      change: () => {
        click(getHead('"floor"'));
        type(element.querySelector('select[name="method"]')!, '2');
      },
      expected: [
        [{ method: 'ceil' }, { method: 'round' }],
        [{ num: 1 }, { num: 2 }]
      ]
    },
    'typing one value for all the rows': {
      change: () => {
        click(getHead('num'));
        type(element.querySelector('input[name="num"]')!, '9');
      },
      expected: [
        [{ method: 'ceil' }, { method: 'floor' }],
        [{ num: 9 }, { num: 9 }]
      ]
    },
    'adding a row': {
      change: () => {
        click(getHead('1'));
        click(getButton('InsertAfter'));
      },
      expected: [
        [{ method: 'ceil' }, { method: 'floor' }],
        [{ num: 1 }, {}, { num: 2 }]
      ]
    },
    'pasting many values': {
      change: () => {
        click(getHead('num'));
        paste(element.querySelector('input[name="num"]'), '3\n4\n5');
      },
      expected: [
        [{ method: 'ceil' }, { method: 'floor' }],
        [{ num: 3 }, { num: 4 }, { num: 5 }]
      ]
    }
  };

  test.each([
    { change: 'typing another value in a row' },
    { change: 'choosing another value in a column' },
    { change: 'typing one value for all the rows' },
    { change: 'adding a row' },
    { change: 'pasting many values' }
  ])('the link is always up to date', ({ change }) => {
    //@Given a page with a table
    open();
    const entries = window.history.length;

    //@When <change>
    CHANGES[change].change();

    //@Then the link of the page already has this change, before anything else is clicked
    expect(readLink().map((heads) => heads.map(({ expression }) => expression))).toEqual(
      CHANGES[change].expected
    );

    //@And the browser has no new entry in its history
    expect(window.history.length).toBe(entries);
  });

  const BROKEN_LINKS: Record<string, string> = {
    'whose end was cut off': SENT.slice(0, -13),
    'that has only its first characters': SENT.slice(0, 5),
    'with a changed character': `${SENT.slice(0, 30)}${SENT[30] === 'A' ? 'B' : 'A'}${SENT.slice(31)}`,
    'with a # part that is not a table': 'details'
  };

  test.each([
    { problem: 'whose end was cut off', hasMessage: true },
    { problem: 'that has only its first characters', hasMessage: true },
    { problem: 'with a changed character', hasMessage: true },
    { problem: 'with a # part that is not a table', hasMessage: false }
  ])('links that cannot be read', ({ problem, hasMessage }) => {
    //@Given a link <problem>
    const link = BROKEN_LINKS[problem];

    //@When opening it
    open(link);

    //@Then the page has the default table
    expect(getRows()).toEqual(DEFAULT_ROWS);

    //@And a message says that the link is not complete: <hasMessage>
    expect(getAlert().includes(NOT_COMPLETE)).toBe(hasMessage);
    expect(getAlert().includes('default table')).toBe(hasMessage);
  });

  test('a link that is not complete stays in the address bar', () => {
    //@Given a page that was opened with a link whose end was cut off
    const link = BROKEN_LINKS['whose end was cut off'];
    open(link);

    //@When nothing is changed
    //@Then the address bar still has this link, and not the one of the default table
    expect(window.location.hash).toBe(`#${link}`);

    //@When typing another value in a row
    click(getHead('1'));
    type(element.querySelector('input[name="num"]')!, '7');

    //@Then the address bar has the link of the table on the page
    expect(readLink()[1]).toEqual([{ expression: { num: 7 } }, { expression: { num: 2 } }]);
  });

  const ENCODINGS: Record<string, (link: string) => string> = {
    'replaced + / and = by %2B %2F and %3D': encodeURIComponent,
    'encoded it twice': (link) => encodeURIComponent(encodeURIComponent(link)),
    'replaced + by a space': (link) => link.replace(/\+/g, ' '),
    'added a full stop at the end': (link) => `${link}.`
  };

  test.each([
    { change: 'replaced + / and = by %2B %2F and %3D' },
    { change: 'encoded it twice' },
    { change: 'replaced + by a space' },
    { change: 'added a full stop at the end' }
  ])('a link that an app has encoded', ({ change }) => {
    //@Given a link where an app has <change>
    // The first one of many links that has all the characters.
    const notes = Array.from({ length: 500 }, (_, i) => `note ${i}${'x'.repeat(i % 7)}`);
    const note = notes.find((text) =>
      /(?=.*\+)(?=.*\/).*=/.test(createLink([{}], [{ num: 5, note: text }]))
    )!;
    const link = ENCODINGS[change](createLink([{}], [{ num: 5, note }]));

    //@When opening it
    open(link);

    //@Then the page has the table that was sent, without a message
    expect(getRows()).toEqual([`5"${note}"`]);
    expect(getAlert()).toBe('');
  });

  test('another link in the same tab', async () => {
    //@Given a page that is already open with one table and its results
    open();
    await runOracle();
    expect(element.textContent).toContain('result');

    //@When pasting the link of another table into the address bar
    await wait(() => {
      window.location.hash = SENT;
    });

    //@Then the page has the table of the new link, without the old results
    expect(getRows()).toEqual(SENT_ROWS);
    expect(getCols()).toEqual(['"round"']);
    expect(element.textContent).not.toContain('result');

    //@When going back in the browser
    await wait(() => window.history.back());

    //@Then the page has the first table
    expect(getRows()).toEqual(DEFAULT_ROWS);
  });

  test('a link that cannot be read in the same tab', async () => {
    //@Given a page that is already open with one table
    open(SENT);

    //@When pasting a link whose end was cut off into the address bar
    await wait(() => {
      window.location.hash = createLink([{}], [{ num: 8 }]).slice(0, -8);
    });

    //@Then the page still has its table
    expect(getRows()).toEqual(SENT_ROWS);

    //@And a message says that the link is not complete
    expect(getAlert()).toContain(NOT_COMPLETE);
    expect(getAlert()).not.toContain('default table');

    //@When clicking a link to a part of the page, such as #details
    await wait(() => {
      window.location.hash = 'details';
    });

    //@Then the page still has its table
    expect(getRows()).toEqual(SENT_ROWS);
    expect(window.location.hash).toBe('#details');
  });

  test.each([
    { value: NaN },
    { value: Infinity },
    { value: -Infinity },
    { value: -0 },
    { value: '0.10' },
    { value: 'NaN' },
    { value: "数学, a | b and 'quotes'" },
    { value: false },
    { value: new Date(0) }
  ])('values in the link', async ({ value }) => {
    //@Given a table with the value <value>
    const key =
      value instanceof Date
        ? 'date'
        : { number: 'num', string: 'text', boolean: 'flag' }[typeof value as string]!;
    open(undefined, { defaultRows: [{ [key]: value }], defaultCols: [{}] });

    //@When opening the link of the page
    open();

    //@Then the value is still <value>
    expect(Object.is((await runOracle())[0][key], value) || value instanceof Date).toBe(true);
    expect(calls[0]).toEqual({ [key]: value });
    expect(getAlert()).toBe('');
  });

  test.each([{ value: NaN }, { value: Infinity }, { value: new Date(0) }])(
    'numbers and dates to choose from',
    async ({ value }) => {
      //@Given a page that offers <value> in a list
      const props = { colSelections: { option: [value instanceof Date ? new Date(1) : 1, value] } };
      open(undefined, { ...props, defaultRows: [{ option: value }], defaultCols: [{}] });

      //@When opening a link with this value
      open(undefined, props);

      //@Then the value is chosen, without a message
      expect(await runOracle()).toEqual([{ option: value }]);
      expect(getAlert()).toBe('');
      click(element.querySelectorAll('aside > label')[1].querySelector('a'));
      expect(element.querySelector<HTMLSelectElement>('select[name="option"]')!.value).toBe('1');
    }
  );

  test('pasting NaN', async () => {
    //@Given a page with a column of numbers
    open();
    click(getHead('num'));

    //@When pasting the values 1, NaN and text into it
    paste(element.querySelector('input[name="num"]'), '1\nNaN\ntext');

    //@Then the table has 1, NaN and an empty value
    expect(getRows()).toEqual(['1', 'NaN', '-empty-']);
    open();
    expect(getRows()).toEqual(['1', 'NaN', '-empty-']);
  });

  test('a value that the page no longer offers', () => {
    //@Given a link with a value that is not in the list of the page any more, in a row and in a column
    const link = createLink(
      [{ method: 'ceil' }, { method: 'trunc' }],
      [{ num: 1 }, { num: 2, method: 'sign' }]
    );

    //@When opening it
    open(link);

    //@Then the table still has both values
    expect(getCols()).toEqual(['"ceil"', '"trunc"']);
    expect(getRows()).toEqual(['1-empty-', '2"sign"']);

    //@And a message names each value, and its row or column
    expect(getAlert()).toContain('method "trunc" in column 2');
    expect(getAlert()).toContain('method "sign" in row 2');
    click(getHead('"trunc"'));
    const select = element.querySelector<HTMLSelectElement>('select[name="method"]')!;
    expect(select.selectedOptions[0].textContent).toContain('trunc');

    //@And the link of the page still has them
    expect(window.location.hash).toBe(`#${link}`);
  });

  test('links of older versions', async () => {
    //@Given a link that was made with version 0.3.1
    const link = OLD_LINK;

    //@When opening it
    open(link);

    //@Then the page has the same rows and columns
    await runOracle();
    expect(calls).toEqual([
      { num: 1.5, note: '数学, a | b', method: 'ceil' },
      { num: 1.5, note: 'x', method: 'floor' },
      { num: Infinity, date: new Date(0), method: 'ceil' },
      { num: Infinity, date: new Date(0), note: 'x', method: 'floor' },
      { num: -2, text: '0.10', flag: false, method: 'ceil' },
      { num: -2, text: '0.10', flag: false, note: 'x', method: 'floor' }
    ]);
    expect(getAlert()).toBe('');

    //@And the link of the page is the same
    expect(window.location.hash).toBe(`#${link}`);
  });

  test('React strict mode', () => {
    //@Given a page that renders TestOracle inside of StrictMode
    const isStrict = true;

    //@When opening a link
    open(SENT, {}, isStrict);

    //@Then the page has the table of the link and not the default one
    expect(getRows()).toEqual(SENT_ROWS);
  });

  test('the page around the table renders again', async () => {
    //@Given a page with an edited row, whose default rows are a new array each time
    open();
    click(getHead('1'));
    type(element.querySelector('input[name="num"]')!, '7');

    //@When the page renders again, and a link to a part of the page is clicked
    act(() => root!.render(getPage()));
    await wait(() => {
      window.location.hash = 'details';
    });
    act(() => root!.render(getPage()));

    //@Then the table still has the edited row, and people can go on editing it
    expect(getRows()).toEqual(['7', '2']);
    type(element.querySelector('input[name="num"]')!, '8');
    click(getButton('InsertAfter'));
    expect(getRows()).toEqual(['8', '-empty-', '2']);
    expect(readLink()[1].map(({ expression }) => expression)).toEqual([{ num: 8 }, {}, { num: 2 }]);
  });

  test('default rows that arrive later', () => {
    //@Given a page whose default rows are empty while they are downloaded
    open(undefined, { defaultRows: [] });

    //@When the default rows arrive
    act(() => root!.render(getPage()));

    //@Then the page has them
    expect(getRows()).toEqual(DEFAULT_ROWS);
  });

  test('typing a negative number', () => {
    //@Given a page with a column of numbers
    open();
    click(getHead('1'));
    const field = element.querySelector<HTMLInputElement>('input[name="num"]')!;
    type(field, '');

    //@When typing -1.5 one character after the other
    [...'-1.5'].forEach((character) => type(field, `${field.value}${character}`));

    //@Then the value is -1.5
    expect(field.value).toBe('-1.5');
    expect(readLink()[1][0]).toEqual({ expression: { num: -1.5 } });
  });

  test('a website that is rendered on a server', () => {
    //@Given a server and a browser that load the parts of the page in another order
    const renderPage = (otherParts: string[]): string[] => {
      let html = '';
      jest.isolateModules(() => {
        const styled = require('styled-components').default;
        otherParts.forEach(
          (tag) => styled(tag)`
            color: red;
          `
        );
        const { createElement } = require('react');
        const { TestOracle: Page } = require('jest-bdd-generator/UI/TestOracle');
        (globalThis as any).TextEncoder ??= require('node:util').TextEncoder;
        html = require('react-dom/server').renderToString(
          createElement(Page, {
            defaultCols: [],
            defaultRows: [],
            colSelections: {},
            execute: async () => ''
          })
        );
      });
      return html.match(/class="[^"]*"/g) ?? [];
    };

    //@When both render the page
    const server = renderPage(['p', 'section', 'div', 'article', 'span', 'label', 'div']);
    const browser = renderPage([]);

    //@Then the elements have the same class names, so the page that a link opens has its styles
    expect(server.length).toBeGreaterThan(3);
    expect(browser).toEqual(server);
  });
});
