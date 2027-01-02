---
id: agents
title: A large project with AI agents
---

# A large project with AI agents

*A typical use: a team whose agents write most of the code and the tests, with hundreds of examples.*

Your agents write the code, and they write its tests too. All the tests pass, but you still have to find out whether the code does what you asked for, and you can't read hundreds of tests after every change.

So you read the feature files instead. You and the agents agree on them first, then the agents write the tests and the code, and you look at the report.

## 1. Agree on the rules

Tell your agents how you want to work, in the instructions that they read in your repository:

```md title="./AGENTS.md"
## Order of work
1. Describe the behavior in `docs/features`. Wait for a review of the feature files before you go on.
2. Run `npx jbgen testfile pathGherkinInput=<feature file>` to create the tests, and write the code of each step under its comment.
3. Write the implementation.
4. Run `npx jbgen report`. It must exit with code 0, without pending steps.

## Rules
- Never change a feature file to make a test pass. Ask first.
- Keep the step comments, such as `//@Then the price is <price>`, the same as in the feature file.
- The cells of `Examples` are JavaScript or JSON: `"hello"` is text, and `hello` is an identifier.
```

An agent can still forget them. Review every change in `docs/features` yourself, and run the report in your CI.

## 2. Split the features into a tree

You want to review one topic at a time, and to let several agents work at once. Use a folder for each area, with a small feature file for each topic:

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

Your tests get the same tree, so you and the agents find the tests of a feature right away. See [Organize features and tests](../pathRules.md).

## 3. Let the agent start from the features

```bash
npx jbgen testfile pathGherkinInput=./docs/features/orders
npx jbgen report
```

The agent gets `tests/orders/discount.test.ts` and `tests/orders/shipping.test.ts`, with all your examples and a TODO for each step. In the report, you see these scenarios as pending. Look for them before you call the work done, because the command exits with code 0 when steps are pending.

Then the agent writes the code of the steps, and the implementation:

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

The agent runs only the folder that it works on, and you run all of them.

## 4. Change the feature first

Later, you want to be sure about larger orders, and add an example to the discounts:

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

This exits with code 1, because no test has your new example yet. Let the agent update the tests:

```bash
npx jbgen testfile pathGherkinInput=./docs/features/orders/discount.feature pathOutput=./tests/orders/discount.test.ts
npx jbgen report
```

The test has your new row, and the code of the steps is still there. You also notice when an agent changes a row in the tests, or the text of a step comment: the report fails until the tests agree with your feature file again.

## What you still read yourself

The report tells you that each step has code, and that this code passes. It can't tell you whether the code really checks what the step says. When a feature is new, open its tests and read the code under the `Then` comments.
