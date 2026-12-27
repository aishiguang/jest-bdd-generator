---
id: overview
title: Jest BDD Generator
sidebar_label: Overview
slug: /
---

# Jest BDD Generator

Write what your software does in feature files that everybody can read, and keep testing it with plain Jest.

You describe the behavior in Gherkin:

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

Your test stays a normal Jest test, with each step as a comment in front of its code:

```ts title="./tests/greet.test.ts"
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

:::warning Text in `Examples` needs quotes
Unlike in Cucumber, the cells are JavaScript or JSON: `"Ada"` is text, and `Ada` is an identifier that your tests have to define. See [Cells of Examples](../exampleCells.md).
:::

**[Write your first test](./firstTest.md)**

## Why you need it

- **Cucumber and Jest want opposite things from your code.** Cucumber wants steps that many scenarios share. Jest wants tests that don't depend on anything else.
- **Other tools make you choose a side.** You move to another test runner, or you write your Jest tests again as step definitions.
- **Here you keep your tests.** The steps are comments, so the tests that you have can stay, and they run with Jest alone.

[See the reasons, and a comparison with other tools](./why.md)

## What you can do

| You have | You get | |
| --- | --- | --- |
| A feature file | Jest tests with a place for the code of each step | [Generate tests](../genTests.md) |
| Features and tests | A report in Cucumber style, with the result of every example | [Report the results](../genReports.md) |
| Jest tests | A feature file | [Generate features](../genGherkins.md) |
| A function with many inputs | A table of its results, to check and copy into `Examples` | [Test Oracle](../testOracle.md) |

## Ways to use it

- [One feature file, many teams](../userStories/oneFeatureManyTeams.md): the teams around TikTok's i18n SDK tested four languages of code with the same feature files.
- [Add BDD to an existing Jest project](../userStories/existingTests.md): start from the tests that you have.
- [A large project with AI agents](../userStories/agents.md): review the features, and let the agents write the tests.

Do you use version 0.3? Read [Updating from 0.3](../updating.md) first.
