# jbgen

The short name of [jest-bdd-generator](https://www.npmjs.com/package/jest-bdd-generator), which generates Jest tests from Gherkin features, and Gherkin features and Cucumber style reports from Jest tests.

```shell
npx jbgen report    # run the tests and generate a Cucumber style HTML report
npx jbgen test      # generate the tests from a Gherkin feature file
npx jbgen doc       # generate a Gherkin feature file from the tests
npx jbgen comments  # generate the step comments of the tests
```

Options go after the command, for example:

```shell
npx jbgen report pathFeatureInput=./docs/features pathTestsInput=./tests pathOutput=./docs/reports
```

`npx jbgen --help` lists the commands, and `npx jbgen report --help` the options of one.

This package has no features of its own. It runs the jest-bdd-generator installed in your project. If there is none, it runs the one that comes with it. See the [documentation](https://github.com/tiktok/jest-bdd-generator#readme) for how to write features and tests.
