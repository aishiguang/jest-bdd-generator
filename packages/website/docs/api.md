---
id: api
title: Use it from code
---
# Use it from code
Everything that the commands do is also a function. The commands only read the options of the command line, call these functions, and print the result, so the options, defaults and path rules are the same:

| Command | Function | Result |
| --- | --- | --- |
| `jbgen report` | `runTests()` | `false` when a scenario failed |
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

`jest-bdd-generator` needs Node.js. For the browser, or for code that isn't in a file, use the classes from `jest-bdd-generator/lib/...`. They work on text, so give `transpile()` a `fileName` that ends with `.test.tsx` if the tests have JSX. `transpiler.syntaxErrors` lists the syntax errors in the tests.
