# Notes for AI assistants and contributors

## Cells of `Examples` are JavaScript or JSON
This is a rule of the project, and it differs from Cucumber. In every feature file, and in every command:

- `"hello"` is text. `hello` is an identifier that the tests have to define or import. Never treat them as the same.
- `<b>hello</b>` is a React element, and only valid when the tests are a `.test.tsx` file. `"<b>hello</b>"` is text. The scenarios are in [`jsxCells.feature`](packages/sdk/docs/features/jsxCells.feature).
- An empty cell is `undefined`.
- A cell that is not a valid expression, such as `hello world`, is an error. Don't guess that it is text.
- A line of dashes directly under the header, such as `| --- | --- |` or `---|---`, is a divider line and not an example.

Users read the rule in [`packages/website/docs/exampleCells.md`](packages/website/docs/exampleCells.md) and [`packages/sdk/README.md`](packages/sdk/README.md). The code is in [`packages/sdk/src/example-cells.ts`](packages/sdk/src/example-cells.ts), and the scenarios are in [`genReport.feature`](packages/sdk/docs/features/genReport.feature) and [`edgeCases.feature`](packages/sdk/docs/features/edgeCases.feature).

## The commands are a thin layer over the SDK
Everything that a command does is a function of the SDK, in [`packages/sdk/src/api`](packages/sdk/src/api). A command in `packages/sdk/src/commands` only reads and formats the options, calls that function, and prints the result. Don't put path finding, defaults, checks, warnings or file writing in a command, because they would not work for users of the SDK.

## Order of work
1. Describe the behavior in a `packages/sdk/docs/features/*.feature` file.
2. Write the Jest tests in `packages/sdk/tests`, with the same steps as `//@Given`, `//@When`, `//@Then` and `//@And` comments. When a change is about how a report finds its steps, also add a feature and its tests to `packages/sdk/tests/samples`, where `reportAgreesWithJest.test.ts` compares the report with Jest.
3. Implement it.
