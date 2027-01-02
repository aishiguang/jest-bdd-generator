---
id: pathRules
title: Organize features and tests
---

# Organize features and tests in a tree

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

The same rules work [from code](./api.md):
```ts
import { runTests, genTest } from 'jest-bdd-generator';

await runTests({ pathFeatureInput: './docs/features/math' });
await genTest({ pathGherkinInput: './docs/features/math' });
```

To see such a tree in use, read [A large project with AI agents](./userStories/agents.md).
