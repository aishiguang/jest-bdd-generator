---
id: oneFeatureManyTeams
title: One feature file, many teams
---

# One feature file, many teams

*How TikTok's i18n SDK shared its test cases, and how to do the same with version 1.0.*

## The story

TikTok's i18n SDK had a JavaScript version with Jest tests, and Python, Java and Objective-C teams who tested theirs. The example tables for all of them came from the operation team. They wrote feature files, and the feature file was how the test cases were handed over:

1. The JavaScript developer hosted a [Test Oracle](../testOracle.md) page, which ran the SDK for a whole table of inputs at once.
2. The operation team built their example tables on this page.
3. They shared the link of the page with each other, and checked each other's tables. The table is part of the link, which is why the page keeps it in the URL hash.
4. They wrote the feature files with these tables, and sent them to the developers as the new checkpoints. By then, the files were fully reviewed.
5. The JavaScript developer updated the Jest tests from the feature files, with the API of this project. The Python, Java and Objective-C teams followed the same feature files, and each had its own way to update its tests.

There was a gap in this setup. The tables were filled with the output of the page, and that output was trusted to be accurate, although it might not be. The developer had to maintain it together with the page. The same page also helped with this: it was a window to try many inputs in one batch, and to see whether the SDK was working and the results were right.

## Do the same with 1.0

The rest of this page is a small example that you can copy. It is not the code of TikTok's SDK. The function to test returns the plural form of a number:

```ts title="./src/plural.ts"
export function getPluralForm(locale: string, num: number): string {
  return new Intl.PluralRules(locale).select(num);
}
```

### 1. Host a page for the tables

Give the page your function, the rows and the columns to start with:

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

### 2. Review the table by its link

Every change on the page is in its link at once. Whoever opens the link gets the same rows and columns, and nothing is stored on a server. The link has only the inputs, so the reviewer clicks **run** and checks the results.

:::warning The results are what your code does, not what is right
The page runs your own function. If the function has a mistake, the table has it too, and a test that is made from this table passes. This is what the review is for: somebody who knows the language has to read the results.
:::

### 3. Write the feature file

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

If teams with other languages read the same file, keep every cell a JSON value, such as `5`, `"few"` or `true`. In this project, cells can also be [other JavaScript expressions](../exampleCells.md), but another language can't read those. The quotes are part of the cell, so the other teams have to read each cell as JSON too.

### 4. Write the Jest tests once

Each step of the feature file is a comment in the test, in front of its code:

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

The report shows the feature file with the result of each row, so people who don't read the code can read it too.

### 5. Update the tests when a new file arrives

Now the feature file comes back with two more rows:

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

A short script updates the tests of all the feature files:

```js title="./scripts/update-tests.mjs"
import { genTest } from 'jest-bdd-generator';

const files = await genTest({ pathGherkinInput: './docs/features', pathOutput: './tests' });
files.forEach(({ warnings }) => warnings.forEach((warning) => console.warn(warning)));
```

```bash
node scripts/update-tests.mjs
npx jbgen report
```

The rows of `test.each()` are now the ones of the feature file, and the code of the steps stays as it was. `jbgen test` does the same [from the command line](../genTests.md).

If a row has another result than your code, its scenario fails in the report. The report can't tell you which of the two is wrong. Ask the people who wrote the table before you change either of them.

This updates the Jest tests only. The tests in other languages need their own tool that reads Gherkin.
