import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

const TESTS = `import { describe, test, expect } from '@jest/globals';

describe('math', () => {
  test.each([
    { a: 1, b: 2 },
    { a: 2, b: 3 }
  ])('add', ({ a, b }) => {
    //@Given a number <a>
    const input = a;

    //@Then the sum is <b>
    expect(input + 1).toBe(b);
  });
});
`;

function getFeature(...rows: string[]) {
  return `Feature: math

Scenario Outline: add
  Given a number <a>
  Then the sum is <b>

Examples:
| a | b |
${rows.join('\n')}
`;
}

describe('divider lines in Examples tables', () => {
  let cwd = '';

  /** A project where `jest-bdd-generator` can be imported by its name. */
  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'divider-'));
    fs.mkdirSync(path.join(cwd, 'node_modules'));
    fs.symlinkSync(SDK_ROOT, path.join(cwd, 'node_modules/jest-bdd-generator'), 'junction');
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };`
    );
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    const fullPath = path.join(cwd, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  function runNode(...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, args, { cwd });
    return { status, output: `${stdout}${stderr}` };
  }

  function run(command: string, ...args: string[]) {
    return runNode(path.join(SDK_ROOT, `bin/${command}.js`), ...args);
  }

  /** The tables of examples in a feature file, as the SDK and the web UI read them. */
  function readTables(gherkin: string) {
    write('input.feature', gherkin);
    const script = `
      const { TestGeneratorFromSource } = require('jest-bdd-generator/lib/gherkin-to-test');
      const source = require('fs').readFileSync('input.feature').toString();
      const { feature } = new TestGeneratorFromSource().compileGherkinFromSource(source);
      const scenarios = feature.children.flatMap((child) => child.rule?.children ?? [child]);
      console.log(JSON.stringify({ feature, tables: scenarios.flatMap(({ scenario }) =>
        scenario.examples.map(({ tableBody }) =>
          tableBody.map(({ cells, location }) => ({ line: location.line, cells: cells.map((c) => c.value) }))
        )
      ) }));`;
    const { status, output } = runNode('-e', script);
    expect({ status, output }).toMatchObject({ status: 0 });
    return JSON.parse(output);
  }

  test.each([
    { divider: '| --- | --- |' },
    { divider: '|---|---|' },
    { divider: '---|---' },
    { divider: '--- | ---' },
    { divider: '| :--- | ---: |' },
    { divider: ':---|:---:' },
    { divider: '|:-:|--------|' }
  ])(
    'divider line under the header',
    async ({ divider }) => {
      //@Given a feature file with <divider> under the header of its examples
      write('docs/features/math.feature', getFeature(divider, '| 1 | 2 |', '| 2 | 3 |'));

      //@When calling gen-test
      const generated = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then the generated tests have only the examples
      expect(generated).toMatchObject({ status: 0 });
      const rows = fs
        .readFileSync(path.join(cwd, 'tests/math.test.ts'))
        .toString()
        .match(/\{ a: .+ \}/g);
      expect(rows).toEqual(['{ a: 1, b: 2 }', '{ a: 2, b: 3 }']);

      //@When calling gen-report
      write('tests/math.test.ts', TESTS);
      const { status, output } = run('gen-report');

      //@Then the report has one passed scenario for each example
      expect(output).toContain('2 scenarios (2 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'divider lines in several tables',
    async () => {
      //@Given a scenario with two tables of examples, and a rule with another one
      //@And each table has a divider line, one of them after a comment
      const gherkin = `Feature: math

Scenario Outline: add
  Given a number <a>

Examples: small
| a |
---
| 1 |

Examples: big
| a |
# the numbers
| --- |
| 100 |

Rule: negative
  Scenario Outline: subtract
    Given a number <a> and <b>

  Examples:
    | a  | b  |
    :---:|---:
    | -1 | -2 |
`;

      //@When reading the feature file with the SDK
      const { tables } = readTables(gherkin);

      //@Then every table has only its examples
      //@And the lines of the examples are the ones of the file
      expect(tables).toEqual([
        [{ line: 9, cells: ['1'] }],
        [{ line: 15, cells: ['100'] }],
        [{ line: 24, cells: ['-1', '-2'] }]
      ]);
    },
    TIMEOUT
  );

  test.each([
    { row: '| "---" | "---" |', place: 'under the header' },
    { row: '| -1 | --- |', place: 'under the header' },
    { row: '| - | - |', place: 'under the header' },
    { row: '| | |', place: 'under the header' },
    { row: '| --- | --- |', place: 'after the first example' }
  ])(
    'rows that are not a divider line',
    async ({ row, place }) => {
      //@Given a feature file with <row> <place>
      const rows = place === 'under the header' ? [row, '| 1 | 2 |'] : ['| 1 | 2 |', row];

      //@When reading the feature file with the SDK
      const { tables } = readTables(getFeature(...rows));

      //@Then the row is still an example
      const cells = tables[0].map((example: { cells: string[] }) => `| ${example.cells.join(' | ')} |`);
      expect(cells.map((text: string) => text.replace(/ +/g, ' '))).toEqual(
        rows.map((text) => (text === '| | |' ? '| | |' : text))
      );
    },
    TIMEOUT
  );

  test(
    'divider line with another number of columns',
    async () => {
      //@Given a feature file with "---|---|---" under a header with two columns
      write('docs/features/math.feature', getFeature('---|---|---', '| 1 | 2 |'));

      //@When calling gen-test
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then a short message has the position of the line
      expect(output).toContain('(9:1)');
      expect(output.trim().split('\n').length).toBeLessThan(5);

      //@And the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'lines of dashes outside of Examples',
    async () => {
      //@Given a feature file with lines of dashes in a data table, a doc string and a description
      const gherkin = `Feature: math

Scenario Outline: empty table
  Given a number <a>

Examples:
| a |

Scenario: add
---
  Given a table
    | a   |
    | --- |
    | 1   |
  And a text
    """
    | a |
    ---
    """
`;

      //@When reading the feature file with the SDK
      const { scenario } = readTables(gherkin).feature.children[1];

      //@Then none of them are changed
      expect(scenario.description).toBe('---');
      expect(
        scenario.steps[0].dataTable.rows.map((row: { cells: { value: string }[] }) => row.cells[0].value)
      ).toEqual(['a', '---', '1']);
      expect(scenario.steps[1].docString.content).toBe('| a |\n---');
    },
    TIMEOUT
  );

  test(
    'Cucumber of the same process is not changed',
    async () => {
      //@Given a project that also uses the Gherkin parser of Cucumber
      write('tests/math.test.ts', TESTS);
      write(
        'run.js',
        `const { runTests } = require('jest-bdd-generator');
const gherkin = require(require.resolve('@cucumber/gherkin', { paths: [${JSON.stringify(SDK_ROOT)}] }));
const source = require('fs').readFileSync('docs/features/math.feature').toString();
const countRows = () => {
  const builder = new gherkin.AstBuilder(() => '1');
  const document = new gherkin.Parser(builder, new gherkin.GherkinClassicTokenMatcher()).parse(source);
  return document.feature.children[0].scenario.examples[0].tableBody.length;
};
const before = countRows();
runTests().then((passed) => console.log(JSON.stringify({ passed, before, after: countRows() })));`
      );

      //@When calling runTests() of the SDK with a divider line in a feature file
      write('docs/features/math.feature', getFeature('| --- | --- |', '| 1 | 2 |', '| 2 | 3 |'));
      const { output } = runNode('run.js');

      //@Then the scenarios pass
      expect(output).toContain('2 scenarios (2 passed)');

      //@And the Gherkin parser of Cucumber still reads a divider line as a row
      expect(output).toContain('{"passed":true,"before":3,"after":3}');
    },
    TIMEOUT
  );

  test(
    'text of dashes in the tests',
    async () => {
      //@Given a test with the text "---" in all the examples
      const tests = TESTS.replace('{ a: 1, b: 2 }', "{ a: '---', b: '---1' }").replace(
        '{ a: 2, b: 3 }',
        "{ a: '----', b: '----1' }"
      );
      write('tests/math.test.ts', tests);

      //@When calling gen-doc
      expect(run('gen-doc', 'pathTestsInput=./tests/math.test.ts')).toMatchObject({ status: 0 });

      //@Then the cells of the feature file have quotes
      const feature = fs.readFileSync(path.join(cwd, 'docs/features/math.feature')).toString();
      expect(feature).toMatch(/\|\s+"---"\s+\|\s+"---1"\s+\|/);
      expect(feature).not.toMatch(/\|\s*---/);

      //@And gen-test and gen-report read them as text
      const { output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');
      expect(output).toContain('{ a: "---", b: "---1" }');
      expect(run('gen-report').output).toContain('2 scenarios (2 passed)');
    },
    TIMEOUT
  );
});
