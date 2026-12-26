---
id: existingTests
title: Add BDD to an existing Jest project
---

# Add BDD to an existing Jest project

*A typical use: the project has Jest tests that work, but only its developers can read them.*

You don't have to write the feature files by hand, or rewrite the tests. Start with the tests that you have, get a feature file and a report from them, and then replace the code in the feature file by words, one scenario at a time.

## The project

This is a small shopping cart, and the tests that it already has:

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

Install the package next to the Jest that your project already has, and generate the feature file:

```bash
npm install --save-dev jest-bdd-generator
npx jbgen doc pathTestsInput=./tests/cart.test.ts pathOutput=./docs/features/cart.feature
```

The tests are not changed. Each `describe()` becomes a feature, each `test()` a scenario, and each `expect()` a step. The rows of `test.each()` become `Examples`:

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

## 2. Get a report

```bash
npx jbgen report
```

This runs your tests with your own Jest and its config, and writes an HTML report to `./docs/reports`. You can already share it. It lists every scenario and its result, but its steps are still code.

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

The second test starts with the same code as the first one, so its `Given` comment doesn't need to be typed. This command adds the comments that it knows to the tests that don't have any yet:

```bash
npx jbgen comments pathTestsInput=./tests/cart.test.ts pathOutput=./tests/cart.test.ts
```

It writes to the tests file itself, so commit your work before, and look at the changes after. It is most useful in a file that repeats the same setup in many tests. It also marks the end of the code that it found with a `//# end of matched` line, which you can remove.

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

## 4. Keep it

```bash
npx jbgen report
```

The report now reads like the feature file. The command exits with code 1 when a scenario fails, or when a step of the feature file has no code, so your CI can run it.

From here on, the feature file is yours. `jbgen doc` would write it again from the tests, so don't call it for this file any more. When the examples change, change them in the feature file first, and let [`jbgen test`](../genTests.md) update the tests.

You can stop after any scenario. A feature file can have some steps in words and others that are still code.
