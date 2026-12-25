---
id: generateTests
title: Testing code Generation
---
# Generating Testing Code

Once any of your `test()` cases are set up, all the steps within them can be reused. This API transpiles the input file, identifies implemented steps, and groups them based on the corresponding Gherkin. With a well-prepared Gherkin file, most of the testing code can be auto-generated with ease.

## Updating `Examples`
Managing large example tables can lead to mistakes. The newly generated file will update the test cases according to the Gherkin's `Examples` content, converting them into `test.each` blocks to handle different inputs.

Each cell is copied as JavaScript or JSON, so **text needs quotes**: `"hello"` is text, and `hello` is an identifier that your tests have to define. See [Cells of Examples](./exampleCells.md).

## Adding New `Scenarios`
If a `Scenario` is missing its implementation, the API will search for each step within the scenario, sequence the related statements, and generate the necessary test code.

## Code Invocation
To generate tests programmatically, you can invoke the API as follows:
```ts
import { TestGeneratorFromSource } from 'jest-bdd-generator/lib/gherkin-to-test/TestGeneratorFromSource';

const generator = new TestGeneratorFromSource();
const steps = generator.compileKnownStepsFromSource(jestSource);
const ret = generator.generateGherkinFromSource(steps, gherkinSource);
```

## CLI
You can also use the CLI to generate tests:
```bash
npx gen-test pathTestsInput=./tests/noImplement.test.ts pathGherkinInput=./docs/features/successfulMathRound.feature pathOutput=./tests/generatedTests.test.ts
```

Without `pathTestsInput`, the tests file has the name of the Gherkin file, in the `./tests` folder. If that file doesn't exist yet, it is created with a blank template for each scenario:
```bash
npx gen-test pathGherkinInput=./docs/features/format.feature
# >>> ./tests/format.test.ts
```
If it already exists, its steps are reused. It is not overwritten: the result is printed, or saved to `pathOutput`.

A feature can have several tests files, or a folder of them. Their steps are reused too, and only the scenarios that none of them have are generated. See [Organize features and tests](./pathRules.md).

## Web UI
You can try the demo version of our web UI for generating test code [here](/demos/generateTests).