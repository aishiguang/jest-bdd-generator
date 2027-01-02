---
id: existingTests
title: Add BDD to an existing Jest project
---

# Add BDD to an existing Jest project

*A typical use: a developer whose Jest tests work, but only developers can read them.*

You maintain a project with many Jest tests. Your product manager or your testers ask what is covered, and you want to show them something that they can read. You don't have the time to write everything again.

So you start with the tests that you have. On the first day you get a feature file and a report from them. After that, you replace the code in the feature file by words, one scenario at a time.

## Your project

Say that you have a small shopping cart with these tests:

```ts title="./src/cart.ts"
export function getTotal(prices: number[], coupon?: string): number {
  const sum = prices.reduce((total, price) => total + price, 0);
  return coupon === 'HALF' ? sum / 2 : sum;
}
```

```ts title="./tests/cart.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getTotal } from '../src/cart';

describe('Shopping cart', () => {
  test('total without a coupon', () => {
    const prices = [10, 20];
    const total = getTotal(prices);
    expect(total).toBe(30);
  });

  test.each([
    { coupon: 'HALF', result: 15 },
    { coupon: 'OLD', result: 30 }
  ])('total with a coupon', ({ coupon, result }) => {
    const prices = [10, 20];
    const total = getTotal(prices, coupon);
    expect(total).toBe(result);
  });
});
```

## 1. Get a feature file from the tests

Install the package next to your own Jest, and generate the feature file:

```bash
npm install --save-dev jest-bdd-generator
npx jbgen doc pathTestsInput=./tests/cart.test.ts pathOutput=./docs/features/cart.feature
```

Your tests are not changed. Each `describe()` becomes a feature, each `test()` a scenario, and each `expect()` a step. The rows of `test.each()` become `Examples`:

```gherkin
Feature: Shopping cart

Scenario: total without a coupon
  Then expect(total).toBe(30);

Scenario Outline: total with a coupon
  Then expect(total).toBe(result);
Examples:
|  coupon    |  result    |
|  "HALF"    |    15      |
|   "OLD"    |    30      |
```

A tests file with several `describe()` blocks can't become one feature file. [Split it first](../genGherkins.md).

## 2. Share a first report

```bash
npx jbgen report
```

This runs your tests with your own Jest and its config, and writes an HTML report to `./docs/reports`. Send it to your colleagues: they can already see every scenario and its result. The steps are still code.

## 3. Replace the code by words

Agree on the words with the people who will read the feature file, and write them there:

```gherkin title="./docs/features/cart.feature"
Feature: Shopping cart

Scenario: total without a coupon
  Given a cart with the prices 10 and 20
  When adding up the prices
  Then the total is 30

Scenario Outline: total with a coupon
  Given a cart with the prices 10 and 20
  When using the coupon <coupon>
  Then the total is <result>
Examples:
| coupon | result |
| "HALF" | 15     |
| "OLD"  | 30     |
```

Then write the same words as comments in the first test. Each comment is in front of the code of its step:

```ts title="./tests/cart.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getTotal } from '../src/cart';

describe('Shopping cart', () => {
  test('total without a coupon', () => {
    //@Given a cart with the prices 10 and 20
    const prices = [10, 20];

    //@When adding up the prices
    const total = getTotal(prices);

    //@Then the total is 30
    expect(total).toBe(30);
  });

  test.each([
    { coupon: 'HALF', result: 15 },
    { coupon: 'OLD', result: 30 }
  ])('total with a coupon', ({ coupon, result }) => {
    const prices = [10, 20];
    const total = getTotal(prices, coupon);
    expect(total).toBe(result);
  });
});
```

Your second test starts with the same code as the first one, so you don't have to type its `Given` comment. Let this command copy the comment to every test that has the same code, and no comments yet:

```bash
npx jbgen comments pathTestsInput=./tests/cart.test.ts pathOutput=./tests/cart.test.ts
```

It writes to your tests file, so commit your work before, and look at the changes after. You save the most time in a file that repeats the same setup in many tests. Remove the `//# end of matched` lines that it adds, if you don't want them.

Write the comments that are still missing by hand. The tests file is then:

```ts title="./tests/cart.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getTotal } from '../src/cart';

describe('Shopping cart', () => {
  test('total without a coupon', () => {
    //@Given a cart with the prices 10 and 20
    const prices = [10, 20];

    //@When adding up the prices
    const total = getTotal(prices);

    //@Then the total is 30
    expect(total).toBe(30);
  });

  test.each([
    { coupon: 'HALF', result: 15 },
    { coupon: 'OLD', result: 30 }
  ])('total with a coupon', ({ coupon, result }) => {
    //@Given a cart with the prices 10 and 20
    const prices = [10, 20];

    //@When using the coupon <coupon>
    const total = getTotal(prices, coupon);

    //@Then the total is <result>
    expect(total).toBe(result);
  });
});
```

## 4. Work from the feature file

```bash
npx jbgen report
```

Your colleagues now read the report in the words that you agreed on. Run the command in your CI too: it exits with code 1 when a scenario fails, or when a step of the feature file has no code.

From here on, you edit the feature file by hand. Don't call `jbgen doc` for it any more, because that writes it again from the tests. When an example changes, change it in the feature file first, and let [`jbgen testfile`](../genTests.md) update the tests.

You can stop after any scenario and go on another day. Until then, the feature file has some steps in words and others that are still code.
