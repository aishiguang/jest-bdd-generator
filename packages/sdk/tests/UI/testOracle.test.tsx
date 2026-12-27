/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import React from 'react';
import { TestOracle } from 'jest-bdd-generator/UI/TestOracle';
import { click, closePage, mouse, open, paste, type } from './browser';

type Rounding = { num: number; method: 'ceil' | 'floor' };

const round = async ({ num, method }: Partial<Rounding>) => String(Math[method!](num!));

const RoundingTable = () => (
  <TestOracle<Rounding>
    defaultRows={[{ num: 1.5 }, { num: -1.5 }]}
    defaultCols={[{ method: 'ceil' }, { method: 'floor' }]}
    colSelections={{ num: 0, method: ['ceil', 'floor'] }}
    execute={round}
  />
);

const RESULTS: Record<string, React.ReactNode> = {
  'an element': <b title="n = 1">one</b>,
  'a list of elements': (
    <ul>
      {['one', 'other'].map((name) => (
        <li key={name}>{name}</li>
      ))}
    </ul>
  ),
  'text that looks like it': '<b>one</b>',
  nothing: undefined
};

const PROBLEMS: Record<string, () => Promise<React.ReactNode>> = {
  'rejects its promise': () => Promise.reject(new Error('too large')),
  'throws an error': () => {
    throw new Error('too large');
  }
};

describe('UI/testOracle', () => {
  let page: HTMLElement;

  beforeEach(() => {
    // The page keeps its table in the link.
    window.history.replaceState(null, '', '/');
  });

  afterEach(closePage);

  function openNumbers(
    numbers: number[],
    props: Partial<React.ComponentProps<typeof TestOracle<Rounding>>> = {}
  ) {
    return open(
      <TestOracle<Rounding>
        defaultRows={numbers.map((num) => ({ num }))}
        defaultCols={[{ method: 'ceil' }]}
        colSelections={{ num: 0, method: ['ceil', 'floor'] }}
        execute={round}
        {...props}
      />
    );
  }

  const getButton = (name: string) =>
    [...page.querySelectorAll<HTMLElement>('button, input[type="button"]')].find(
      (button) => (button.textContent || button.getAttribute('value')) === name
    );
  /** The first label of the table has the titles. */
  const getRows = () => [...page.querySelectorAll('aside > label')].slice(1);
  const getRowTexts = () => getRows().map((row) => row.textContent);
  const getTitle = (name: string) =>
    [...page.querySelectorAll('aside > label:first-child a')].find((title) => title.textContent === name);
  const getColumn = (column: number) =>
    page.querySelector(`article > section > div > div:first-child > span:nth-child(${column}) > label`)!;
  const getCell = (row: number, column: number) =>
    page.querySelector(`article > section > div > div:nth-child(${row + 1}) > span:nth-child(${column})`)!;

  test.each([
    { row: 1, column: 1, result: '2' },
    { row: 1, column: 2, result: '1' },
    { row: 2, column: 1, result: '-1' },
    { row: 2, column: 2, result: '-2' }
  ])('results of a table', async ({ row, column, result }) => {
    //@Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    page = open(<RoundingTable />);
    const before = getCell(row, column).textContent;

    //@When clicking run
    await click(getButton('run'));

    //@Then the cell in row <row> and column <column> changes from -- to <result>
    expect(before).toBe('--');
    expect(getCell(row, column).textContent).toBe(result);
  });

  test.each([
    { kind: 'an element', html: '<b title="n = 1">one</b>' },
    { kind: 'a list of elements', html: '<ul><li>one</li><li>other</li></ul>' },
    { kind: 'text that looks like it', html: '&lt;b&gt;one&lt;/b&gt;' },
    { kind: 'nothing', html: '--' }
  ])('results with HTML', async ({ kind, html }) => {
    //@Given a function that returns <kind>
    page = openNumbers([1], { execute: async () => RESULTS[kind] });

    //@When clicking run
    await click(getButton('run'));

    //@Then the HTML of the cell is <html>
    expect(getCell(1, 1).innerHTML).toBe(html);
  });

  test.each([
    { problem: 'rejects its promise', html: '<s title="Error: too large">Error</s>' },
    { problem: 'throws an error', html: 'too large' }
  ])('a function that fails', async ({ problem, html }) => {
    //@Given a function that <problem> for the number 2
    page = openNumbers([1, 2], {
      execute: ({ num }) => (num === 2 ? PROBLEMS[problem]() : Promise.resolve(<b>one</b>))
    });

    //@When clicking run
    await click(getButton('run'));

    //@Then the cell of the number 2 is <html>
    expect(getCell(2, 1).innerHTML).toBe(html);

    //@And the cell of the number 1 still has its result
    expect(getCell(1, 1).innerHTML).toBe('<b>one</b>');
  });

  test('the fields of a row', async () => {
    //@Given a page with a number, a list of methods, a date and a note
    page = open(
      <TestOracle<Rounding & { date: Date }>
        defaultRows={[{ num: 1, note: 'first' }]}
        defaultCols={[{ method: 'ceil' }]}
        colSelections={{ num: 0, method: ['ceil', 'floor'], date: new Date(0) }}
        execute={round}
      />
    );

    //@When clicking the number of the first row
    await click(getRows()[0].querySelector('a'));

    //@Then the page has an <input> for the number, a <select> for the method and a <textarea> for the note
    expect(page.querySelector<HTMLInputElement>('input[name="num"]')!.value).toBe('1');
    expect(
      [...page.querySelectorAll('select[name="method"] > option')].map((option) => option.textContent)
    ).toEqual(['-none', 'ceil', 'floor']);
    expect(page.querySelector<HTMLTextAreaElement>('textarea[name="note"]')!.value).toBe('first');

    //@And the date has an <input> of the type "datetime-local"
    expect(page.querySelector('input[name="date"]')!.getAttribute('type')).toBe('datetime-local');

    //@And the <input> of the number has the focus
    const input = page.querySelector('input[name="num"]');
    expect(document.activeElement).toBe(input);

    //@When clicking the note of the first row, and then the number again
    const focused: (Element | null)[] = [];
    const [num, note] = getRows()[0].querySelectorAll('a');
    await click(note);
    focused.push(document.activeElement);
    await click(num);
    focused.push(document.activeElement);

    //@Then first the <textarea> of the note has the focus, and then the <input> of the number
    expect(focused).toEqual([page.querySelector('textarea[name="note"]'), input]);
  });

  test.each([
    { button: 'InsertBefore', rows: ['1', '-empty-', '2', '3'] },
    { button: 'InsertAfter', rows: ['1', '2', '-empty-', '3'] },
    { button: 'Delete', rows: ['1', '3'] }
  ])('adding and deleting rows', async ({ button, rows }) => {
    //@Given a page with the numbers 1, 2 and 3, where the row of 2 is open
    page = openNumbers([1, 2, 3]);
    await click(getRows()[1].querySelector('a'));

    //@When clicking <button>
    await click(getButton(button));

    //@Then the rows are <rows>
    expect(getRowTexts()).toEqual(rows);
  });

  test('a choice that fills in other fields', async () => {
    //@Given a list of currencies, where each currency has its number of digits
    page = open(
      <TestOracle<{ currency: string; digits: number }>
        defaultRows={[{ currency: 'USD', digits: 2 }]}
        defaultCols={[{}]}
        colSelections={{
          currency: [
            { value: 'USD', digits: 2 },
            { value: 'JPY', digits: 0 }
          ],
          digits: 0
        }}
        execute={async ({ digits }) => (1).toFixed(digits)}
      />
    );

    //@When choosing "JPY" instead of "USD" in the first row
    await click(getRows()[0].querySelector('a'));
    const select = page.querySelector<HTMLSelectElement>('select[name="currency"]')!;
    const option = [...select.options].find(({ text }) => text === 'JPY')!;
    await type(select, option.value);

    //@Then the row has the currency "JPY" and 0 digits
    expect([...getRows()[0].querySelectorAll('a')].map((cell) => cell.textContent)).toEqual(['"JPY"', '0']);
    expect(page.querySelector<HTMLInputElement>('input[name="digits"]')!.value).toBe('0');
  });

  test('pasting a column of a spreadsheet', async () => {
    //@Given a page with the numbers 1 and 2
    page = openNumbers([1, 2]);

    //@When clicking the title of the column, and pasting 10, 20 and 30 on separate lines
    await click(getTitle('num'));
    const receiver = [...page.querySelectorAll('div')].find(
      (element) => element.textContent === 'paste multiple lines here'
    )!;
    await paste(receiver, '10\r\n20\r\n30');

    //@Then the rows are 10, 20 and 30
    expect(getRowTexts()).toEqual(['10', '20', '30']);

    //@And the page shows each pasted value in <b>
    expect([...receiver.querySelectorAll('b')].map((value) => value.textContent)).toEqual(['10', '20', '30']);
  });

  test('sorting the rows by a column', async () => {
    //@Given a page with the numbers 2, 3 and 1, and a function to sort them
    page = openNumbers([2, 3, 1], { sort: async () => (row) => row.expression.num! });

    //@When clicking the title of the method
    await click(getColumn(1).querySelector('a'));

    //@Then the rows are 1, 2 and 3, and the title has ↓
    expect(getRowTexts()).toEqual(['1', '2', '3']);
    expect(getColumn(1).querySelector('i')!.textContent).toBe('↓');

    //@When clicking it again
    await click(getColumn(1).querySelector('a'));

    //@Then the rows are 3, 2 and 1, and the title has ↑
    expect(getRowTexts()).toEqual(['3', '2', '1']);
    expect(getColumn(1).querySelector('i')!.textContent).toBe('↑');
  });

  function mockClipboard() {
    const writeText = jest.fn(async (text: string) => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    return writeText;
  }

  test.each([
    { format: 'Gherkin', separator: ' | ' },
    { format: 'XLS', separator: '\t' }
  ])('copying the table', async ({ format, separator }) => {
    //@Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    page = open(<RoundingTable />);
    const writeText = mockClipboard();

    //@When choosing <format> and clicking copy
    const label = [...page.querySelectorAll('label')].find((element) => element.textContent === format)!;
    await click(label.querySelector('input'));
    await click(getButton('copy'));

    //@Then the clipboard has the titles and the results, separated by <separator>
    const table = [
      ['num', 'ceil', 'floor'],
      ['1.5', '2', '1'],
      ['-1.5', '-1', '-2']
    ];
    expect(writeText.mock.calls).toEqual([[table.map((row) => row.join(separator)).join('\n')]]);
  });

  test('copying the selected cells', async () => {
    //@Given a page with the numbers 1.5 and -1.5, and the methods ceil and floor
    page = open(<RoundingTable />);
    const writeText = mockClipboard();

    //@When dragging the mouse over the cells of floor, and clicking copy
    await mouse(getCell(1, 2), 'mousemove');
    await mouse(getCell(1, 2), 'mousedown', true);
    await mouse(getCell(2, 2), 'mousemove', true);
    await mouse(getCell(2, 2), 'mousemove', true);
    await mouse(getCell(2, 2), 'mouseup');
    await click(getButton('copy'));

    //@Then the clipboard only has the column of floor
    expect(writeText.mock.calls).toEqual([['num | floor\n1.5 | 1\n-1.5 | -2']]);
  });

  const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>;

  const COPIED: Record<string, React.ReactNode> = {
    'an element': <b title="n = 1">one</b>,
    'a component': <Hello name="Ann" />,
    'elements in a list': [<b key="1">one</b>, ' ', <i key="2">two</i>],
    'an element with spaces': <div> few </div>,
    'an element with a quote': <b>say "hi"</b>,
    'an element with a | sign': <b>a | b</b>,
    'an element without text': <hr />,
    text: ' a | b ',
    'text in quotes': '"one"',
    'a number': 1.5,
    false: false,
    nothing: undefined,
    'a list of text': ['one', 'two']
  };

  async function copyResult(kind: string, format: 'Gherkin' | 'XLS') {
    page = openNumbers([1], { execute: async () => COPIED[kind] });
    const writeText = mockClipboard();
    const html = page.innerHTML;
    await click(page.querySelector(`input[value="${format === 'XLS' ? 'xls' : format}"]`));
    await click(getButton('copy'));
    expect(writeText).toHaveBeenCalledTimes(1);
    // Copying doesn't leave anything on the page.
    expect(page.innerHTML.length).toBe(html.length);
    return writeText.mock.calls[0][0].split('\n')[1];
  }

  test.each([
    { kind: 'an element', copied: '"one"' },
    { kind: 'a component', copied: '"Hello Ann"' },
    { kind: 'elements in a list', copied: '"one two"' },
    { kind: 'an element with spaces', copied: '"few"' },
    { kind: 'an element with a quote', copied: '"say \\\\"hi\\\\""' },
    { kind: 'an element with a | sign', copied: '"a \\| b"' },
    { kind: 'an element without text', copied: '""' }
  ])('copying results that are React elements', async ({ kind, copied }) => {
    //@Given a function that returns <kind>
    expect(Object.keys(COPIED)).toContain(kind);

    //@When choosing "Gherkin" and clicking copy
    const row = await copyResult(kind, 'Gherkin');

    //@Then the clipboard has the text that the cell shows, in quotes: <copied>
    expect(row).toBe(`1 | ${copied}`);
  });

  test.each([
    { kind: 'text', copied: ' a | b ' },
    { kind: 'text in quotes', copied: '"one"' },
    { kind: 'a number', copied: '1.5' },
    { kind: 'false', copied: 'false' },
    { kind: 'nothing', copied: '' },
    { kind: 'a list of text', copied: 'one,two' }
  ])('copying other results', async ({ kind, copied }) => {
    //@Given a function that returns <kind>
    expect(Object.keys(COPIED)).toContain(kind);

    //@When choosing "Gherkin" and clicking copy
    const row = await copyResult(kind, 'Gherkin');

    //@Then the clipboard has the result as it is: <copied>
    expect(row).toBe(`1 | ${copied}`);
  });

  test('copying React elements to a spreadsheet', async () => {
    //@Given a function that returns an element with a | sign
    const kind = 'an element with a | sign';

    //@When choosing "XLS" and clicking copy
    const row = await copyResult(kind, 'XLS');

    //@Then the clipboard has the text in quotes, and | has no backslash
    expect(row).toBe('1\t"a | b"');
  });
});
