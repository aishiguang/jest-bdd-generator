---
id: agents
title: A large project with AI agents
---

# A large project with AI agents

*A typical use: agents write most of the code and the tests, and there are hundreds of examples.*

When an agent writes both the code and its tests, passing tests only say that the two agree with each other. Somebody still has to check that they do what was asked for, and nobody can read hundreds of tests after every change.

The feature files are what people and agents agree on. People review the feature files, which are short and in words. The agents write the tests and the code, and the report compares the tests with the feature files.

## 1. Agree on the rules

Agents read the instructions in your repository, so write down who owns what:

```md title="./AGENTS.md"
## Order of work
1. Describe the behavior in `docs/features`. Wait for a review of the feature files before you go on.
2. Run `npx jbgen test pathGherkinInput=<feature file>` to create the tests, and write the code of each step under its comment.
3. Write the implementation.
4. Run `npx jbgen report`. It must exit with code 0, without pending steps.

## Rules
- Never change a feature file to make a test pass. Ask first.
- Keep the step comments, such as `//@Then the price is <price>`, the same as in the feature file.
- The cells of `Examples` are JavaScript or JSON: `"hello"` is text, and `hello` is an identifier.
```

These are only instructions. What makes sure that they are followed is the review of changes in `docs/features`, and the report in your CI.

## 2. Split the features into a tree

One long file is hard to review, and hard to work on for several agents at once. Use a folder for each area, with a small feature file for each topic:

```gherkin title="./docs/features/orders/discount.feature"
Feature: Discounts

Scenario Outline: discount for large orders
  Given an order of <amount>
  Then the price is <price>

Examples:
| amount | price |
| 99     | 99    |
| 100    | 90    |
```

```gherkin title="./docs/features/orders/shipping.feature"
Feature: Shipping

Scenario Outline: cost of the shipping
  Given a parcel to <country>
  Then the shipping costs <cost>

Examples:
| country | cost |
| "FR"    | 5    |
| "JP"    | 20   |
```

The tests have the same tree, so everybody knows where the tests of a feature are. See [Organize features and tests](../pathRules.md).

## 3. Let the agent start from the features

```bash
npx jbgen test pathGherkinInput=./docs/features/orders
npx jbgen report
```

The first command creates `tests/orders/discount.test.ts` and `tests/orders/shipping.test.ts`, with all the examples and a TODO for each step. The report shows these scenarios as pending. Pending steps don't change the exit code, so a report with exit code 0 can still have work to do.

Now the agent writes the code of the steps, and the implementation:

```ts title="./src/orders.ts"
export function getPrice(amount: number): number {
  return amount >= 100 ? amount * 0.9 : amount;
}

export function getShipping(country: string): number {
  return country === 'FR' ? 5 : 20;
}
```

```ts title="./tests/orders/discount.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getPrice } from '../../src/orders';

describe('Discounts', () => {
  test.each([
    { amount: 99, price: 99 },
    { amount: 100, price: 90 }
  ])('discount for large orders', ({ amount, price }) => {
    //@Given an order of <amount>
    expect(amount).toBeGreaterThan(0);

    //@Then the price is <price>
    expect(getPrice(amount)).toBe(price);
  });
});
```

```ts title="./tests/orders/shipping.test.ts"
import { describe, test, expect } from '@jest/globals';
import { getShipping } from '../../src/orders';

describe('Shipping', () => {
  test.each([
    { country: 'FR', cost: 5 },
    { country: 'JP', cost: 20 }
  ])('cost of the shipping', ({ country, cost }) => {
    //@Given a parcel to <country>
    expect(country).toHaveLength(2);

    //@Then the shipping costs <cost>
    expect(getShipping(country)).toBe(cost);
  });
});
```

```bash
npx jbgen report pathFeatureInput=./docs/features/orders
```

With the path of a folder, an agent runs only the area that it works on.

## 4. Change the feature first

Later, somebody adds an example to the discounts:

```gherkin title="./docs/features/orders/discount.feature"
Feature: Discounts

Scenario Outline: discount for large orders
  Given an order of <amount>
  Then the price is <price>

Examples:
| amount | price |
| 99     | 99    |
| 100    | 90    |
| 200    | 180   |
```

```bash
npx jbgen report
```

This exits with code 1, because no test has the new example. The feature file and the tests can't drift apart without anybody noticing. To update the tests:

```bash
npx jbgen test pathGherkinInput=./docs/features/orders/discount.feature pathOutput=./tests/orders/discount.test.ts
npx jbgen report
```

The rows of `test.each()` are updated, and the code of the steps stays. The same happens when an agent changes a row in the tests, or the text of a step comment: the report fails until the two agree again.

## What still needs people

The report checks that each step of the feature files has code in a test, and that this code passes. It can't tell whether the code under a comment really checks what the step says. Read some of the steps yourself, first of all the `Then` steps of a new feature.
