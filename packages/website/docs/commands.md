---
id: commands
title: Commands
---

# Commands
| Command | What it does |
| --- | --- |
| `npx jbgen report` | Runs the tests and writes a Cucumber style HTML report |
| `npx jbgen test` | Generates tests from a feature file |
| `npx jbgen doc` | Generates a feature file from the tests |
| `npx jbgen comments` | Adds the step comments to the tests |

`jbgen` is short for `jest-bdd-generator`, and both names do the same. Add `--help` to see the options of a command.

Install the package in your project first, with `npm install --save-dev jest-bdd-generator`. Without it, `npx jbgen` looks for another package with the name `jbgen`, which is not ours. `npx jest-bdd-generator report` always finds this package.

The commands of earlier versions, `gen-report`, `gen-test`, `gen-doc` and `gen-comments`, still work.

To call them from code instead, see [Use it from code](./api.md).
