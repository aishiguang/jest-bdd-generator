---
id: updating
title: Updating from 0.3
---

# Updating from 0.3

Your features, tests, commands and imports keep working. Check these points, because they need a change in some projects:
- **Node.js 18** is no longer supported.
- **Jest is no longer included.** Install your own, as in the [requirements](#requirements-of-10). `npm install --save-dev jest@27 ts-jest@27` gives you the versions that 0.3 included.
- **The packages of the web UI are no longer installed for you.** They are in the [requirements](#requirements-of-10).
- **`gen-report` exits with code 1** when a scenario fails, is undefined or has no Jest result. A CI job that was green with a failing scenario becomes red.
- **`gen-report` with a single feature file** only uses tests files with the same name: `math.feature` uses `math.test.ts` and `math.round.test.ts`, and no longer `mathRound.test.ts`. Rename the tests file, or pass it with `pathTestsInput`.
- **The names of files generated from a folder** have changed: `gen-doc` writes `math.feature` instead of `math.test.feature`, and `gen-test` writes `math.test.ts` instead of `math.ts`. Delete the old ones.
- **Subfolders are included, and kept in the output.** The report of `./docs/features/math/round.feature` is now `./docs/reports/math/round-report.html` instead of `./docs/reports/round-report.html`, so check scripts that open or upload it. `gen-report` without options also runs the tests in subfolders of `./tests`.
- **The commands `gen-report`, `gen-doc`, `gen-test` and `gen-comments`** still work, but show a warning. The warning goes to the standard error, so scripts that read the output are not affected. Use [`jbgen`](./commands.md) instead.
- **Generated tests look different.** A scenario without examples becomes a plain `test()` instead of a `test.each()` with an empty table, and the code is indented.
- **Generated features look different.** The `Examples` come after the steps, and text values have quotes, such as `"one"`.
- A backslash before a slash, as in `//@Then the result is N \/ 3`, is optional in a step comment. Versions before 1.0 needed it, and those comments keep working: `N \/ 3` and `N / 3` are the same step.

## Requirements of 1.0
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
