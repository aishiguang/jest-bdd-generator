---
id: oneFeatureManyTeams
title: One feature file, many teams
---

# One feature file, many teams

*The teams around TikTok's i18n SDK tested four languages of code with the same feature files.*

## Who they were

- **The operation team** wrote the test cases, as tables of examples.
- **The JavaScript developer** built the i18n SDK, and tested it with Jest.
- **The Python, Java and Objective-C teams** followed the same test cases, and updated their own tests.

They all needed the same list of cases. When the operation team had new ones, everybody had to get them.

## What they did

1. **The operation team filled in a table.** They opened a [Test Oracle](../testOracle.md) page that the JavaScript developer hosted for them, entered their inputs, and got the results of the i18n SDK for all of them in one batch.
2. **They checked each other's tables.** The results came from the i18n SDK, so they could be wrong. Whoever made a table sent the link of the page to a colleague, who opened the same table and checked it.
3. **They sent the feature file.** The checked table went into a feature file, and the file went to the developers as the new checkpoints.
4. **The JavaScript developer updated the Jest tests.** The feature file had been reviewed before it arrived, so the developer updated the tests from it with the API of `jest-bdd-generator`.
5. **The other teams updated theirs.** They took the same feature file, and each team had its own way to bring it into its tests.

The JavaScript developer also used the page alone, to try many inputs at once and see whether the i18n SDK worked properly.

## What they got

- The operation team decided what was tested, in a file that they wrote themselves.
- The developers received test cases that somebody had already checked.
- The JavaScript, Python, Java and Objective-C tests all followed the same cases.

## Try it in your team

You can work in the same way with version 1.0 of `jest-bdd-generator`. The example below is a small one to copy, and not the code of TikTok's i18n SDK. Your function returns the plural form of a number:

```ts title="./src/plural.ts"
export function getPluralForm(locale: string, num: number): string {
  return new Intl.PluralRules(locale).select(num);
}
```

### 1. Give your colleagues a page to fill in

Put your function on a page, with some rows and columns to start with:

```tsx title="./src/PluralOracle.tsx"
import React from 'react';
import { TestOracle } from 'jest-bdd-generator/UI/TestOracle';
import { getPluralForm } from './plural';

export function PluralOracle() {
  return (
    <TestOracle<{ num: number; locale: string }>
      defaultRows={[{ num: 0 }, { num: 1 }, { num: 2 }, { num: 5 }]}
      defaultCols={[{ locale: 'en' }, { locale: 'pl' }, { locale: 'ar' }]}
      colSelections={{ num: Number.NaN, locale: ['en', 'pl', 'ar'] }}
      execute={async ({ num, locale }) =>
        // The quotes of JSON are the ones that text needs in a feature file.
        num === undefined || !locale ? 'NA' : JSON.stringify(getPluralForm(locale, num))
      }
    />
  );
}
```

The page needs `react`, `react-dom`, `styled-components` and `pako` in your project. To see one that is running, open the [plural rules demo](/demos/oracleIntl).

### 2. Check each other's tables

Fill in the table, copy the link from the address bar, and send it to a colleague. Your colleague opens the link, sees the same rows and columns, clicks **run**, and reads the results. If a row has to change, they change it and send you their link back.

:::warning Read the results before you send them
The page shows what your function returns, and that may be wrong. A test that you make from a wrong table passes. Ask somebody who knows the language to read each result.
:::

### 3. Send the feature file

Click **copy**, and paste the table under `Examples:`. Add the `|` at the start and the end of each line:

```gherkin title="./docs/features/plural.feature"
Feature: Plural forms

Scenario Outline: form of a number
  Given the number <num>
  Then the form in English is <en>
  And the form in Polish is <pl>
  And the form in Arabic is <ar>

Examples:
| num | en      | pl     | ar     |
| 1   | "one"   | "one"  | "one"  |
| 2   | "other" | "few"  | "two"  |
```

If you send the file to teams with other programming languages too, write only JSON values in the cells, such as `5`, `"few"` or `true`, and tell them to read each cell as JSON. [Other JavaScript expressions](../exampleCells.md) work in your Jest tests, but not in theirs.

### 4. Write the Jest tests once

When you get the first file, write its steps as comments in your test, each in front of its code:

```ts title="./tests/plural.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getPluralForm } from '../src/plural';

describe('Plural forms', () => {
  test.each([
    { num: 1, en: 'one', pl: 'one', ar: 'one' },
    { num: 2, en: 'other', pl: 'few', ar: 'two' }
  ])('form of a number', ({ num, en, pl, ar }) => {
    //@Given the number <num>
    expect(typeof num).toBe('number');

    //@Then the form in English is <en>
    expect(getPluralForm('en', num)).toBe(en);

    //@And the form in Polish is <pl>
    expect(getPluralForm('pl', num)).toBe(pl);

    //@And the form in Arabic is <ar>
    expect(getPluralForm('ar', num)).toBe(ar);
  });
});
```

```bash
npx jbgen report
```

Send the report to the people who wrote the file. They see their own sentences, with the result of each row.

### 5. Update the tests when a new file arrives

Your colleagues send you the file again, with two more rows:

```gherkin title="./docs/features/plural.feature"
Feature: Plural forms

Scenario Outline: form of a number
  Given the number <num>
  Then the form in English is <en>
  And the form in Polish is <pl>
  And the form in Arabic is <ar>

Examples:
| num | en      | pl     | ar     |
| 0   | "other" | "many" | "zero" |
| 1   | "one"   | "one"  | "one"  |
| 2   | "other" | "few"  | "two"  |
| 5   | "other" | "many" | "few"  |
```

Run a short script to update the tests of all your feature files:

```js title="./scripts/update-tests.mjs"
import { genTest } from 'jest-bdd-generator';

const files = await genTest({ pathGherkinInput: './docs/features', pathOutput: './tests' });
files.forEach(({ warnings }) => warnings.forEach((warning) => console.warn(warning)));
```

```bash
node scripts/update-tests.mjs
npx jbgen report
```

Your `test.each()` now has the new rows, and the code that you wrote for the steps is still there. You can also do this [from the command line](../genTests.md), with `jbgen testfile`.

When a row fails in the report, either the table or your code is wrong. Ask the people who wrote the table before you change one of them.

The teams with other programming languages take the same file, and update their tests with their own tools.
