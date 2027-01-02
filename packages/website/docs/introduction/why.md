---
id: why
title: Why Jest-BDD
sidebar_label:  Why Jest-BDD
---
# Why Jest-BDD

You want feature files that everybody on your team can read, and you want to keep Jest. The two don't fit together by themselves, and most tools close the gap by giving up one side.

## The gap between Cucumber and Jest

There are **two key differences** between **Cucumber** and **Jest**, that make them contradictory in certain aspects:

- **Context**
   1. Unit testing with Jest requires every `test()` to be self-contained and independent, or put in another way, **context-free**.
   1. In the contrast, it is an **anti-pattern** for `Cucumber` to have steps that are **scenario-specific**. It emphasizes reusing across different scenarios, allowing tests to run in various real-world context.

- **Reusing**
  1. One of the powerful aspects of `Cucumber` and the `BDD` approach is the ability to reuse `step` definitions across multiple scenarios and features, allowing you to cover a wide range of test cases with a relatively small amount of code. This reuse is facilitated by writing generic step definitions that can be parameterized to handle different data and contexts.
  1. On the other hand in unit testing, over-reuse is an **anti-pattern** sometimes referred as Utility-Abuse. It often hides important logic, reduce test readability, and introduces unnecessary coupling between tests.

So the same step can be right in Jest, and what Cucumber calls a [feature-coupled step definition](https://cucumber.io/docs/guides/anti-patterns/), an anti-pattern.

**Despite these differences, there are key similarities** that make Jest and BDD approaches resonate:

- `Triple-A` pattern and `Gherkin`:
  - Cucumber divides testing code into steps and runs them in sequence by the Scenarios defined.  
  1. Arrange (Given): Establish the context.
  2. Action (When): Simulate actions or events.
  3. Assertion (Then): Verify outcomes against the expected results.

- `Scenario` as a Unit
  - In Gherkin, the `Scenario` is an equivalent concept to Jest's `test()`. Each Scenario represents a single path or example through a feature, describing a particular behavior of the application in a given situation. 
  - Unlike the `steps` in Gherkin, a `Scenario` do not rely on external context or state. This isolation ensures that tests are deterministic, meaning they will produce the same outcome every time they are run if the code hasn't changed. This characteristic is crucial for identifying and troubleshooting issues quickly and accurately.

In other words, combining the best of both Jest and BDD can create a powerful testing framework with broader capabilities and flexibility.

## What other tools ask you to give up

**[Cucumber.js](https://github.com/cucumber/cucumber-js)** is a test runner of its own. You have two runners and two results, and your scenarios can't use the mocks, snapshots and coverage of Jest.

**[jest-cucumber](https://github.com/bencompton/jest-cucumber)** runs the scenarios in Jest, but you write each test again in its own form:

```js title="With jest-cucumber"
defineFeature(loadFeature('./docs/features/rounding.feature'), (test) => {
  test('Integer pattern', ({ given, when, then }) => {
    let input;
    let output;

    given(/^input number is (.*)$/, (num) => {
      input = Number(num);
    });

    when(/^rounding with (.*)$/, (method) => {
      output = Math[method](input);
    });

    then(/^rounded number is (.*)$/, (result) => {
      expect(output).toBe(Number(result));
    });
  });
});
```

The values of `Examples` arrive as text, and the steps pass values on through variables outside of them. It can also share steps between all features, with `autoBindSteps`, but then you are back at the Cucumber side of the gap.

**[jest-cucumber-fusion](https://www.npmjs.com/package/jest-cucumber-fusion)** and **[cucumber-jest](https://www.npmjs.com/package/cucumber-jest)** also run in Jest, with step definitions in the style of Cucumber. The last release of both was in 2021.

*Checked in December 2026, with jest-cucumber 4.5.0 and Cucumber.js 13.3.0.*

## What you keep here

The same scenario is a normal Jest test, and its steps are comments:

```ts title="With jest-bdd-generator"
test.each([
  { num: 1234.1, method: 'ceil', result: 1235 },
  { num: 1234.9, method: 'floor', result: 1234 }
])('Integer pattern', ({ num, method, result }) => {
  //@Given input number is <num>
  expect(typeof num).toBe('number');

  //@When rounding with <method>
  const rounded = Math[method](num);

  //@Then rounded number is <result>
  expect(rounded).toBe(result);
});
```

- **Your tests stay yours.** They import nothing from this package, and run with Jest alone. You can [start with old tests](../userStories/existingTests.md), one at a time.
- **Each test is complete, and you still don't write a step twice.** When a new scenario has a step that is already in the tests of this feature, [`jbgen testfile`](../genTests.md) copies its code.
- **The values keep their types.** `1235` is a number and `"ceil"` is text, because the [cells of `Examples`](../exampleCells.md) are JavaScript or JSON.
- **The features and the tests stay in step.** The [report](../genReports.md) fails when an example or a step has no test.

## Good for coding with AI

An AI writes code faster than you can read it. A feature file reduces complex behavior to a summary at the top level, in natural language. Reading the features should be enough to know what the software does, because every feature is a statement that you declare and that can be tested.

You agree on the statements, the AI writes the tests and the code, and the report shows which statements hold. See [a large project with AI agents](../userStories/agents.md).

## When Cucumber is the better choice

If you want many scenarios to share the same step definitions, for example in end-to-end tests that are written apart from the code, use Cucumber. It is made for that.

[Write your first test](./firstTest.md)

## More about Behaviour-Driven Development (BDD)
[CucumberJS](https://cucumber.io/docs/installation/javascript/) facilitates behavior-driven development by enabling automated acceptance tests written in plain language. The language, called [Gherkin](https://cucumber.io/docs/gherkin/reference/), bridges the gap between developers, QA engineers, and non-technical stakeholders, allowing them to collaborate on how the software should behave. Gherkin’s natural, human-readable format describes features and expected behaviors, ensuring a shared understanding of the system's requirements.
