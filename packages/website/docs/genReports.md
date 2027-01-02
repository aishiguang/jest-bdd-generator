---
id: generateReports
title: Report Jest in Cucumber style
---

# Generate a Cucumber style report for Jest output


Generate an HTML report for a failing test, which includes failure details and call stacks:
  ```bash
  npx jbgen report pathTestsInput=<some.test.ts> pathFeatureInput=<a_gherkin_file.feature>
  ```
  - The above output will be `a_gherkin_file-report.html` saved in the `./docs/reports` folder.
  - The command exits with code 1 when a scenario fails, is undefined or has no Jest result, or when Jest can't run the tests. Steps that are not implemented yet are pending and don't change the exit code. The report is written either way.
  - The `Examples` of the feature file are matched with the values in the tests, so text needs quotes in both. See [Cells of Examples](./exampleCells.md).
  - The examples of `test.each()` can be objects, arrays or a template table, written in the test or in a `const` of the same file. The values of computed examples, such as `test.each(rows.map(...))`, and of imported ones are not known: a step with one of their columns, such as `<a>`, is shown as undefined.
  - When several examples can't be told apart and one of them fails, all of them are shown as failed.
  - Without `pathTestsInput`, the tests are found by the name of the feature. A folder reports all of its features. See [Organize features and tests](./pathRules.md).

The tests run with the Jest version, config and test environment (such as `jsdom`) of your own project. Jest 24.9 to 30 are supported.
