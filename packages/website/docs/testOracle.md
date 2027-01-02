---
id: testOracle
title: Managing Examples with Test Oracle
---

# Managing Test Examples with Test Oracle

For more information about test oracles, you can visit [Test Oracle on Wikipedia](https://en.wikipedia.org/wiki/Test_oracle). To see how a team shares and checks its tables, read [One feature file, many teams](./userStories/oneFeatureManyTeams.md).

## `Examples` and Combinations of All Options
The combinations of all possible options in test examples form what’s known as a **Cartesian product**. This mathematical concept can result in thousands of combinations. The goal of this Web UI is to handle these combinations efficiently for you.

### Using the Test Oracle Component
Here’s an example of how to integrate the **TestOracle** component into your code:

```tsx
<TestOracle 
  colSelections={colSelections} // Editor configuration of expressions
  defaultCols={defaultCols} // Default columns
  defaultRows={defaultRows} // Default rows
  execute={execute} // Function that processes the combined expression
/>
```

## Explore It with Our Demo:
The [**Rounding methods demo**](/demos/oracleNumber) features a table of various `Math.round` methods:
  - Click **run** in the top-left corner to generate and view the expected results.
  - Click **copy** to copy the table data and use it in your `.feature` files.
  - A result that is a React element is copied as the text that its cell shows, in quotes: `<b>one</b>` becomes `"one"`. Other results are copied as they are, so return `JSON.stringify(text)` for text that needs quotes.

### Working with Selections:
You can easily copy selected data from the table:
  - Drag and select individual cells, or drag across column headers to select and copy entire columns.
  - The selected data can be pasted directly into your Gherkin files.

### Editing Expressions:
You can edit the expressions for both rows (e.g., `9.1`, `-9.1`) and columns (`"ceil"`, `"floor"`):
  - Click the header of any row or column to modify the expression.
  - Any changes you make are in the link of the page at once, so you can share it for a review.

### Sharing the Link
The link has the whole table after the `#` sign, so nothing is stored on a server. Whoever opens it gets the same rows and columns, also when they paste it into a tab where the page is already open.
  - If a part of the link is missing, for example because a chat cut it off, the page says so and shows the default table. Ask for the whole link again.
  - If the link has a value that the page does not offer any more, the table keeps it, and a message names the value and its row or column.
  - The link has only the inputs. Click **run** to see the results.

You can also edit **row headers** (e.g., `num`, `note`) by clicking on the top of the row expression. The selected column will appear in the **Input box**, and the **paste box** supports multiline data separated by `\n` or `\r\n`.

### A More Complex Demo
You can explore a more advanced example of Test Oracle with the [**Intl Plural Rule demo**](/demos/oracleIntl).
