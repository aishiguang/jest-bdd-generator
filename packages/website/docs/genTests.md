---
id: generateTests
title: Testing code Generation
---
# Generating Testing Code

Once any of your `test()` cases are set up, all the steps within them can be reused. This API transpiles the input file, identifies implemented steps, and groups them based on the corresponding Gherkin. With a well-prepared Gherkin file, most of the testing code can be auto-generated with ease.

## Updating `Examples`
Managing large example tables can lead to mistakes. The newly generated file will update the test cases according to the Gherkin's `Examples` content, converting them into `test.each` blocks to handle different inputs.

Each cell is copied as JavaScript or JSON, so **text needs quotes**: `"hello"` is text, and `hello` is an identifier that your tests have to define. With a `.test.tsx` file, a cell can also be a React element: `<b>hello</b>`. See [Cells of Examples](./exampleCells.md).

## Adding New `Scenarios`
If a `Scenario` is missing its implementation, the API will search for each step within the scenario, sequence the related statements, and generate the necessary test code.

## What stays in your tests
Only the tests of the scenarios are updated. Everything else in the file stays as it is: other tests, `beforeEach()`, variables, comments and nested `describe()` blocks.

If you rename a step in the feature file, the code of the old step stays under its old comment, and the new step gets a TODO behind it. Move the code to the new step, and remove the old comment. Steps that you remove from the feature file stay in the tests too.

The rows of `test.each()` come from the feature file. If they are different, they are replaced, also when they were computed, such as `rows.map(...)`.

## Code Invocation
To generate tests programmatically, you can invoke the API as follows:
```ts
import { TestGeneratorFromSource } from 'jest-bdd-generator/lib/gherkin-to-test';

const generator = new TestGeneratorFromSource();
const steps = generator.compileKnownStepsFromSource(jestSource);
const ret = generator.generateJestFromGherkin(steps, gherkinSource);
```

## CLI
You can also use the CLI to generate tests:
```bash
npx jbgen testfile pathTestsInput=./tests/noImplement.test.ts pathGherkinInput=./docs/features/successfulMathRound.feature pathOutput=./tests/generatedTests.test.ts
```

Without `pathTestsInput`, the tests file has the name of the Gherkin file, in the `./tests` folder. If that file doesn't exist yet, it is created with a blank template for each scenario:
```bash
npx jbgen testfile pathGherkinInput=./docs/features/format.feature
# >>> ./tests/format.test.ts
```
If it already exists, its steps are reused. It is not overwritten: the result is printed, or saved to `pathOutput`.

A feature can have several tests files, or a folder of them. Their steps are reused too, and only the scenarios that none of them have are generated. If a step is new or renamed in the feature file, but its scenario has a test in one of the other files, that test is not updated. You get a warning with the file and the step instead. Call the command again with that file to add the step:
```bash
npx jbgen testfile pathGherkinInput=./docs/features/cart.feature pathTestsInput=./tests/cart.unit.test.ts
```
See [Organize features and tests](./pathRules.md).

## Web UI
You can try the demo version of our web UI for generating test code [here](/demos/generateTests).