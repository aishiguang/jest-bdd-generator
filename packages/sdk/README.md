# BDD test tool
[CucumberJS](https://cucumber.io/docs/installation/javascript/) runs automated acceptance tests written in a behavior-driven development (BDD) style. At its core, Cucumber allows the execution of feature documentation written in plain language. This plain language is defined by a language called [Gherkin](https://cucumber.io/docs/gherkin/reference/). Cucumber enables developers, QA engineers, and non-technical stakeholders to collaborate and create a shared understanding of how the software should behave by using these Gherkin specifications, which describe the desired features and their expected behaviors in a natural, human-readable format.

### Describe the steps
Cucumber divides testing code into steps and runs them in sequence by the Scenarios defined.  
1. Setup (Given): Establish the context.
2. Action (When): Perform actions or simulate events.
3. Assertion (Then): Check the outcomes against the expected results.

### Reusing the steps
One of the powerful aspects of Cucumber and the BDD approach is the ability to reuse step definitions across multiple scenarios and features, allowing you to cover a wide range of test cases with a relatively small amount of code. This reuse is facilitated by writing generic step definitions that can be parameterized to handle different data and contexts.

### Tools for Jest.js
In Cucumber, the equivalent concept to Jest's `test()` function is a "Scenario." Each Scenario represents a single path or example through a feature, describing a particular behavior of the application in a given situation. 
Unlike the steps from CucumberJS, in unit testing the functions being tested should not rely on external context or state. This isolation ensures that tests are deterministic, meaning they will produce the same outcome every time they are run if the code hasn't changed. This characteristic is crucial for identifying and troubleshooting issues quickly and accurately.

### Comparison / Mapping:

| Cucumber | Jest |
| --- | --- |
| Feature | `define()` |
| Scenario | `test()` / `it()` |
| Examples | ` .each()` |
| Steps | code statements and `//@STEP:` comments |

### Cells of `Examples` are JavaScript or JSON
**Text needs quotes.** Unlike in Cucumber, each cell under the header is a JavaScript expression or a JSON value, and becomes a value in `test.each()`:

| Cell | In the tests |
| --- | --- |
| `"hello"` | The text `hello` |
| `hello` | An identifier. Your tests have to define or import it. |
| `1.5`, `true`, `null` | The number, boolean or null |
| `"1.5"` | The text `1.5` |
| `[1, 2]`, `{"a": 1}`, `new Date(0)` | The JavaScript expression |
| `<b>hello</b>` | A React element. Only for a `.test.tsx` file. |
| `"<b>hello</b>"` | The text `<b>hello</b>` |
| Empty | `undefined` |
| `hello world` | Not valid. Write `"hello world"`. |

```gherkin
Scenario Outline: greet
  Given the name <name>
  Then the greeting is <greeting>

Examples:
| name    | greeting      |
| "Ada"   | "Hello Ada"   |
| visitor | "Hello guest" |
```

A Markdown divider line, such as `| --- | --- |` or `---|---`, can be under the header. Every command skips it, and it is not an example.

```ts
const visitor = 'guest';

test.each([
  { name: 'Ada', greeting: 'Hello Ada' },
  { name: visitor, greeting: 'Hello guest' }
])('greet', ({ name, greeting }) => {
  //@Given the name <name>
  //@Then the greeting is <greeting>
  expect(`Hello ${name}`).toBe(greeting);
});
```

### Organize features and tests in a tree
Features and tests find each other by their name, which is the path inside `./docs/features` or `./tests`. Any file can be replaced by a series of files, or by a folder. For `docs/features/math.feature`, all of these are used together:

| Tests | |
| --- | --- |
| `tests/math.test.ts` | One file |
| `tests/math.round.test.ts`, `tests/math.floor.test.tsx` | A series |
| `tests/math/round.test.ts`, `tests/math/deep/floor.test.ts` | A folder, with its subfolders |

- **Only a dot or a folder separates the parts of a name.** `math.round` and `math/round` are the same name, and `log` never uses `login.test.ts`, `log-error.test.ts` or `log_in.test.ts`.
- It also works the other way around: `docs/features/math/round.feature` and `docs/features/math/floor.feature` can share `tests/math.test.ts`.
- Each tests file belongs to the feature with the closest name only. If `math/round.feature` exists, then `math.feature` does not use `math/round.test.ts`. A feature without scenarios, such as a `math.feature` that only has a summary of the features in `math/`, takes no tests files away from them.
- Hidden folders and `node_modules` are not read.

Use a folder at any level to run a part of the tree. The reports and generated files keep the same folders:
```bash
npx jbgen report                                           # everything
npx jbgen report pathFeatureInput=./docs/features/math     # docs/reports/math/tests-report.html
npx jbgen testfile pathGherkinInput=./docs/features/math       # creates the missing files in ./tests/math
```

# Requirements
- Node.js 20, 22, or 24 and later.
- Jest 24.9 to 30, installed in your project together with the transformer it needs, such as `ts-jest`. Versions before 1.0 included Jest 27 and `ts-jest`. If your project relied on them, run `npm install --save-dev jest ts-jest`, and add `jest-environment-jsdom` if your tests use js-dom.
- For the web UI only: `react`, `react-dom`, `styled-components`, `pako` and `@monaco-editor/react`.
  `TestGeneration` shows the generated tests without formatting them. To format them like the commands do, give it a function, such as one with Prettier 3:
  ```tsx
  import * as estree from 'prettier/plugins/estree';
  import * as typescript from 'prettier/plugins/typescript';
  import * as prettier from 'prettier/standalone';

  <TestGeneration
    format={(code, options) => prettier.format(code, { ...options, plugins: [estree, typescript] })}
  />;
  ```

# Updating from 0.3
Your features, tests, commands and imports keep working. Check these points, because they need a change in some projects:
- **Node.js 18** is no longer supported.
- **Jest is no longer included.** Install your own, as described above. `npm install --save-dev jest@27 ts-jest@27` gives you the versions that 0.3 included.
- **The packages of the web UI are no longer installed for you.** They are in the list above.
- **`gen-report` exits with code 1** when a scenario fails, is undefined or has no Jest result. A CI job that was green with a failing scenario becomes red.
- **`gen-report` with a single feature file** only uses tests files with the same name: `math.feature` uses `math.test.ts` and `math.round.test.ts`, and no longer `mathRound.test.ts`. Rename the tests file, or pass it with `pathTestsInput`.
- **The names of files generated from a folder** have changed: `gen-doc` writes `math.feature` instead of `math.test.feature`, and `gen-test` writes `math.test.ts` instead of `math.ts`. Delete the old ones.
- **Subfolders are included, and kept in the output.** The report of `./docs/features/math/round.feature` is now `./docs/reports/math/round-report.html` instead of `./docs/reports/round-report.html`, so check scripts that open or upload it. `gen-report` without options also runs the tests in subfolders of `./tests`.
- **The commands `gen-report`, `gen-doc`, `gen-test` and `gen-comments`** still work, but show a warning. The warning goes to the standard error, so scripts that read the output are not affected. Use `jbgen` instead, as described under "Commands".
- **Generated tests look different.** A scenario without examples becomes a plain `test()` instead of a `test.each()` with an empty table, and the code is indented. The title of a new test ends with its feature file and line, such as `add (docs/features/math.feature:3)`. Existing tests keep their titles, and all commands read both kinds.
- **Generated features look different.** The `Examples` come after the steps, and text values have quotes, such as `"one"`.
- A backslash before a slash, as in `//@Then the result is N \/ 3`, is optional in a step comment. Versions before 1.0 needed it, and those comments keep working: `N \/ 3` and `N / 3` are the same step.

# Commands
| Command | What it does |
| --- | --- |
| `npx jbgen report` | Runs the tests and writes a Cucumber style HTML report |
| `npx jbgen testfile` | Generates or updates the tests file of a feature file |
| `npx jbgen doc` | Generates a feature file from the tests |
| `npx jbgen comments` | Adds the step comments to the tests |

`jbgen` is short for `jest-bdd-generator`, and both names do the same. Add `--help` to see the options of a command.

The title of a test that `jbgen testfile` generates is the name of its scenario, then the feature file and the line of the scenario: `add (docs/features/math.feature:3)`. When the test fails in the output of Jest, its title shows which scenario to read. The other commands read the title without that part, and `jbgen testfile` updates the line when the scenario moves.

`jbgen report --json` prints one JSON object instead of the progress of Cucumber, for scripts and AI harnesses. The HTML report is still written, and the exit code is the same:

```json
{
  "success": false,
  "reports": ["docs/reports/tests-report.html"],
  "scenarios": { "total": 2, "passed": 1, "failed": 1, "pending": 0, "undefined": 0, "ambiguous": 0, "skipped": 0 },
  "steps": { "total": 4, "passed": 3, "failed": 1, "pending": 0, "undefined": 0, "ambiguous": 0, "skipped": 0 },
  "failures": [
    {
      "feature": "docs/features/math.feature",
      "line": 3,
      "scenario": "add",
      "status": "failed",
      "step": { "text": "Then the sum is 2", "line": 5 },
      "message": "expect(received).toBe(expected) // Object.is equality\n\nExpected: 2\nReceived: 3",
      "expected": "2",
      "received": "3",
      "code": { "file": "tests/math.test.ts", "line": 8 }
    }
  ]
}
```

A failure of a Scenario Outline also has `exampleLine`, the line of its example. Undefined and ambiguous scenarios are failures too, and pending ones are only counted. When an option is not valid, the object is `{ "success": false, "error": "..." }`.

Install the package in your project first, with `npm install --save-dev jest-bdd-generator`. Without it, `npx jbgen` looks for another package with the name `jbgen`, which is not ours. `npx jest-bdd-generator report` always finds this package.

The commands of earlier versions, such as `gen-report`, still work, but they show a warning because they will be removed in a later version. Replace `gen-report`, `gen-test`, `gen-doc` and `gen-comments` with `jbgen report`, `jbgen testfile`, `jbgen doc` and `jbgen comments`. The options are the same.

# Use it from code
Everything that the commands do is also a function. The commands only read the options of the command line, call these functions, and print the result, so the options, defaults and path rules are the same:

| Command | Function | Result |
| --- | --- | --- |
| `jbgen report` | `runTests()` | `false` when a scenario failed |
| `jbgen report --json` | `runTestsWithSummary()` | The object that `--json` prints |
| `jbgen doc` | `genDoc()` | The generated files |
| `jbgen testfile` | `genTest()` | The generated files |
| `jbgen comments` | `genComments()` | The generated files |

```ts
import { genTest } from 'jest-bdd-generator';

const files = await genTest({ pathGherkinInput: './docs/features/math' });
files.forEach(({ pathInput, pathOutput, content, warnings }) => {
  // `pathOutput` is empty when the code is only returned, and `content` is empty when there is nothing to generate.
});
```

- A path that does not exist throws an `InputError`.
- When some files of a folder can't be generated, a `GenerateError` is thrown after the other ones are written. It has `failures` and `files`.

`jest-bdd-generator` needs Node.js. For the browser, or for code that isn't in a file, use the classes below from `jest-bdd-generator/lib/...`. They work on text, so give `transpile()` a `fileName` that ends with `.test.tsx` if the tests have JSX. `transpiler.syntaxErrors` lists the syntax errors in the tests.

# Features:


## 1. View DEFINED STEPS
```ts
import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';

const transpiler = new JestToGherkin();
transpiler.transpile(jestSource, { fileName: 'a.test.ts' });
const uniqueSteps = transpiler.uniqueSteps;
```

## 1. Generate comments of test code from DEFINED STEPS
```ts
import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';

const transpiler = new JestToGherkin();
transpiler.transpile(jestSource, { fileName: 'a.test.ts' });
const ret = transpiler.generateComments();
```

```bash
npx jbgen comments pathTestsInput=./tests/format.test.ts  # pathOutput=./generatedTest.ts
# >>>./generatedTest.ts
```

## 1. Generate test code from Gherkin Document and DEFINED STEPS
```ts
import { TestGeneratorFromSource } from 'jest-bdd-generator/lib/gherkin-to-test';

const generator = new TestGeneratorFromSource();
const steps = generator.compileKnownStepsFromSource(jestSource);
const ret = generator.generateJestFromGherkin(steps, gherkinSource);
```

```bash
npx jbgen testfile pathTestsInput=./tests/format.test.ts pathGherkinInput=./docs/features/format.feature # pathOutput=./generatedTest.ts
```

## 1. Generate Gherkin from DEFINED STEPS
```ts
import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';

const transpiler = new JestToGherkin();
const ret = transpiler.transpile(jestSource, { fileName: 'a.test.ts' }).outputText;
```
```bash
npx jbgen doc pathTestsInput=./tests/format.test.ts # pathOutput=./doc/features/format.feature

```

**Known limit:** a tests file needs a single `describe()`. Each `describe()` becomes a `Feature:`, also one inside of another, and a feature file can only have one. If the feature file already exists, `jbgen doc` does not replace it and tells you why. Give each `describe()` its own tests file.

## 1. Generate Report.html
```ts
import { runTests } from 'jest-bdd-generator';

// Resolves to false when a scenario failed.
const success = await runTests({
  pathFeatureInput: './docs/features/format.feature', // default = './docs/features'
  pathTestsInput: './tests/format.test.ts', // default = './tests'
  pathOutput: './docs/reports' // default = './docs/reports'
});
```

```bash
npx jbgen report pathTestsInput=./tests/format.test.ts pathFeatureInput=./docs/features/format.feature
#>>> pathOutput DEFAULT ./report.html
```
