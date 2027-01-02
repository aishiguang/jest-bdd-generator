---
id: firstTest
title: Your first test
---

# Your first test

You write a small feature file, get a Jest test from it, and see the result in a report.

## 1. Install

You need Node.js 20, 22, or 24 and later. In the folder of your project:

```bash
npm install --save-dev jest-bdd-generator jest ts-jest typescript
```

Is the folder empty? Run `npm init -y` before. Does your project already run TypeScript tests with Jest? Then install only `jest-bdd-generator`, keep your own config, and go on with the next step.

Tell Jest how to read TypeScript:

```js title="./jest.config.js"
module.exports = { preset: 'ts-jest' };
```

If your `package.json` has `"type": "module"`, call this file `jest.config.cjs`.

## 2. Describe the behavior

```gherkin title="./docs/features/greet.feature"
Feature: Greetings

Scenario Outline: greet a visitor
  Given the name <name>
  Then the greeting is <greeting>

Examples:
| name  | greeting    |
| "Ada" | "Hello Ada" |
| ""    | "Hello you" |
```

:::warning Text in `Examples` needs quotes
Unlike in Cucumber, the cells are JavaScript or JSON: `"Ada"` is text, and `Ada` is an identifier that your tests have to define. See [Cells of Examples](../exampleCells.md).
:::

## 3. Generate the test

```bash
npx jbgen testfile pathGherkinInput=./docs/features/greet.feature
```

You get `./tests/greet.test.ts`, with your examples and a TODO for each step.

## 4. Write the code

Replace each TODO, and the `return 'pending'` under it, by the code of the step:

```ts title="./tests/greet.test.ts"
import { describe, test, expect } from '@jest/globals';
import { greet } from '../src/greet';

describe('Greetings', () => {
  test.each([
    { name: 'Ada', greeting: 'Hello Ada' },
    { name: '', greeting: 'Hello you' }
  ])('greet a visitor', ({ name, greeting }) => {
    //@Given the name <name>
    expect(typeof name).toBe('string');

    //@Then the greeting is <greeting>
    expect(greet(name)).toBe(greeting);
  });
});
```

Then write the function that it tests:

```ts title="./src/greet.ts"
export function greet(name: string): string {
  return `Hello ${name || 'you'}`;
}
```

## 5. See the report

```bash
npx jbgen report
```

Both examples pass. Open `./docs/reports/tests-report.html` to see them with the words of your feature file. The test is a normal Jest test, so `npx jest` runs it too.

## 6. Add an example

Change the feature file first:

```gherkin title="./docs/features/greet.feature"
Feature: Greetings

Scenario Outline: greet a visitor
  Given the name <name>
  Then the greeting is <greeting>

Examples:
| name    | greeting      |
| "Ada"   | "Hello Ada"   |
| ""      | "Hello you"   |
| "Grace" | "Hello Grace" |
```

```bash
npx jbgen report
```

The report fails now, because no test has the new example. Update the test, and your code of the steps stays:

```bash
npx jbgen testfile pathGherkinInput=./docs/features/greet.feature pathOutput=./tests/greet.test.ts
npx jbgen report
```

All three examples pass.

## Where to go next

- You have Jest tests already: [Add BDD to an existing Jest project](../userStories/existingTests.md).
- You have more than a few features: [Organize features and tests](../pathRules.md).
- You want every option: [Commands](../commands.md).
