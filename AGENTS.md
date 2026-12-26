# Notes for AI assistants and contributors

## Cells of `Examples` are JavaScript or JSON
This is a rule of the project, and it differs from Cucumber. In every feature file, and in every command:

- `"hello"` is text. `hello` is an identifier that the tests have to define or import. Never treat them as the same.
- An empty cell is `undefined`.
- A cell that is not a valid expression, such as `hello world`, is an error. Don't guess that it is text.

Users read the rule in [`packages/website/docs/exampleCells.md`](packages/website/docs/exampleCells.md) and [`packages/sdk/README.md`](packages/sdk/README.md). The code is in [`packages/sdk/src/example-cells.ts`](packages/sdk/src/example-cells.ts), and the scenarios are in [`genReport.feature`](packages/sdk/docs/features/genReport.feature) and [`edgeCases.feature`](packages/sdk/docs/features/edgeCases.feature).

## Order of work
1. Describe the behavior in a `packages/sdk/docs/features/*.feature` file.
2. Write the Jest tests in `packages/sdk/tests`, with the same steps as `//@Given`, `//@When`, `//@Then` and `//@And` comments.
3. Implement it.
