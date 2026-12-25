---
id: generateReports
title: Report Jest in Cucumber style
---

# Generate a Cucumber style report for Jest output


Generate an HTML report for a failing test, which includes failure details and call stacks:
  ```bash
  npx gen-report pathTestsInput=<some.test.ts> pathFeatureInput=<a_gherkin_file.feature>
  ```
  - The above output will be `a_gherkin_file-report.html` saved in the `./docs/reports` folder.
  - The command exits with code 1 when a scenario does not pass, or when Jest can't run the tests. The report is written either way.

The tests run with the Jest version, config and test environment (such as `jsdom`) of your own project. Jest 24.9 to 30 are supported.
