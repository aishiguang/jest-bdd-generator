---
id: generateGherkins
title: Gherkin *.feature generation
---

# Generate `*.feature` Files

## View the Corresponding Gherkin for Your Tests
Easily compare or debug your test cases by generating a corresponding `*.feature` file. The API scans through your test functions and comments, formatting them into Gherkin for a clear, structured view.

## Generate New `*.feature` Files
If you're migrating from an existing project, the API can automatically generate Gherkin files based on your test comments, allowing for a seamless transition to BDD. To see this from the first command to the finished feature file, read [Add BDD to an existing Jest project](./userStories/existingTests.md).

## API Usage
To generate a Gherkin document from test cases, use the following command:
```bash
npx jbgen doc pathTestsInput=./tests/failWithF16Round.test.ts pathOutput=./docs/features/generatedFeature.feature
```

In the generated `Examples`, text has quotes, and identifiers and other expressions don't. See [Cells of Examples](./exampleCells.md).

**Known limit:** a tests file needs a single `describe()`. Each `describe()` becomes a `Feature:`, also one inside of another, and a feature file can only have one. If the feature file already exists, `jbgen doc` does not replace it and tells you why. Give each `describe()` its own tests file.

## Web UI
Try our demo Web UI for generating Gherkin files [here](/demos/fullImplement):
- Click the button labeled `Generate Gherkin from DEFINED STEPS` to generate a Gherkin file from your defined steps.
