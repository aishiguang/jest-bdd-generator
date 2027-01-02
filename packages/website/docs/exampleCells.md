---
id: exampleCells
title: Cells of Examples
---

# Cells of `Examples` are JavaScript or JSON

:::warning Text needs quotes
Unlike in Cucumber, each cell under the header is a JavaScript expression or a JSON value. `"hello"` is text, and `hello` is an identifier that your tests have to define or import. For a `.test.tsx` file, it can also be a [React element](#react-elements).
:::

Each row becomes an object in `test.each()`, and each cell becomes one of its values:

| Cell | In the tests |
| --- | --- |
| `"hello"` | The text `hello` |
| `hello` | An identifier. Your tests have to define or import it. |
| `1.5`, `true`, `null` | The number, boolean or null |
| `"1.5"` | The text `1.5` |
| `[1, 2]`, `{"a": 1}`, `new Date(0)` | The JavaScript expression |
| `<b>hello</b>` | A React element. Only for a `.test.tsx` file. |
| `"<b>hello</b>"` | The text `<b>hello</b>` |
| Empty | `undefined` |
| `hello world` | Not valid. Write `"hello world"`. |

## Example

```gherkin title="./docs/features/greet.feature"
Feature: Greetings

Scenario Outline: greet
  Given the name <name>
  Then the greeting is <greeting>

Examples:
| name    | greeting      |
| "Ada"   | "Hello Ada"   |
| visitor | "Hello guest" |
```

```typescript title="./tests/greet.test.ts"
import { describe, test, expect } from '@jest/globals';

const visitor = 'guest';

describe('Greetings', () => {
  test.each([
    { name: 'Ada', greeting: 'Hello Ada' },
    { name: visitor, greeting: 'Hello guest' }
  ])('greet', ({ name, greeting }) => {
    //@Given the name <name>
    expect(typeof name).toBe('string');

    //@Then the greeting is <greeting>
    expect(`Hello ${name}`).toBe(greeting);
  });
});
```

## React elements

When the tests are a `.test.tsx` file, a cell can be JSX:

```gherkin title="./docs/features/greeting.feature"
Feature: Greeting

Scenario Outline: greet
  Given a greeting with <content>
  Then its HTML is <html>

Examples:
| content     | html                 |
| <b>Ada</b>  | "<p><b>Ada</b></p>"  |
| "<b>Ada"    | "<p>&lt;b&gt;Ada</p>" |
```

```tsx title="./tests/greeting.test.tsx"
import { describe, test, expect } from '@jest/globals';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('Greeting', () => {
  test.each([
    { content: <b>Ada</b>, html: '<p><b>Ada</b></p>' },
    { content: '<b>Ada', html: '<p>&lt;b&gt;Ada</p>' }
  ])('greet', ({ content, html }) => {
    //@Given a greeting with <content>
    const greeting = <p>{content}</p>;

    //@Then its HTML is <html>
    expect(renderToStaticMarkup(greeting)).toBe(html);
  });
});
```

- HTML in quotes is still text, so check that you leave out the quotes only for an element.
- The spaces of an element count: `<b> Ada</b>` and `<b>Ada</b>` are different.
- For a feature without tests, choose the file name: `npx jbgen testfile pathTestsInput=./tests/greeting.test.tsx`.

## Divider line under the header

A line of dashes can separate the header from the rows, as in a Markdown table:

```gherkin
Examples:
| name    | greeting      |
| ------- | ------------- |
| "Ada"   | "Hello Ada"   |
```

Every command skips it, so it is not an example. The outer pipes are optional (`---|---`), and colons are allowed (`| :--- | ---: |`). Each cell needs at least three characters, and the line needs as many cells as the header. For the text `---`, write `"---"`.

Divider lines are not part of Gherkin, so other tools, such as Cucumber or the plugin of an editor, can report them as mistakes.

## When a cell breaks the rule

- `jbgen testfile` stops at a cell that is not valid, such as `hello world`, and tells you its line. No file is written. The same happens to a React element when the tests are a `.test.ts` file.
- `jbgen testfile` warns about an identifier that your tests don't have. The generated tests fail until you define or import it.
- `jbgen report` fails a scenario whose cell has no quotes when the tests have the same text as a string, and tells you what to write.
- `jbgen doc` always writes text with quotes, and identifiers and other expressions without them.

A `|` inside a cell is written as `\|`, and a backslash as `\\`, as in every Gherkin table.
