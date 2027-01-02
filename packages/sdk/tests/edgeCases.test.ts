import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';
import * as ts from 'typescript';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 120000;

const COMMANDS = ['gen-test', 'gen-doc', 'gen-comments', 'gen-report'];
const MATH_FEATURE = `Feature: math

Scenario: add
  Given a number
  Then the sum is 2
`;
const ADD_TEST = `test('add', () => {
    //@Given a number
    const a = 1;

    //@Then the sum is 2
    expect(a + 1).toBe(2);
  });`;

function getTests(content: string, before: string = '') {
  return `import { describe, test, expect } from '@jest/globals';
${before}
describe('math', () => {
  ${content}
});
`;
}

describe('commands do not crash on unusual input', () => {
  let cwd = '';

  function createProject(prefix: string) {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', prefix));
    write('package.json', '{}');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };`
    );
  }

  beforeEach(() => createProject('edge-'));

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    const fullPath = path.join(cwd, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  function read(file: string) {
    return fs.readFileSync(path.join(cwd, file)).toString();
  }

  function writeMath() {
    write('docs/features/math.feature', MATH_FEATURE);
    write('tests/math.test.ts', getTests(ADD_TEST));
  }

  function run(command: string, ...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, `bin/${command}.js`), ...args.filter(Boolean)],
      { cwd }
    );
    const output = `${stdout}${stderr}`;
    // A crash prints the source of the error, its stack and the version of Node.js.
    expect(output).not.toMatch(/\n\s+at .+:\d+:\d+\)?\n[\s\S]*\nNode\.js v\d+/);
    expect(output).not.toMatch(/^(Type|Syntax|Reference)Error/m);
    return { status, output };
  }

  function expectValid(source: string) {
    const { diagnostics } = ts.transpileModule(source, { reportDiagnostics: true });
    expect(diagnostics?.map(({ messageText }) => messageText)).toEqual([]);
  }

  test.each([
    { command: 'gen-test', args: '', path: 'docs/features' },
    { command: 'gen-test', args: 'pathGherkinInput=./docs/x.feature', path: 'docs/x.feature' },
    { command: 'gen-doc', args: '', path: 'tests' },
    { command: 'gen-doc', args: 'pathTestsInput=./tests/x.test.ts', path: 'tests/x.test.ts' },
    { command: 'gen-comments', args: '', path: 'tests' },
    { command: 'gen-comments', args: 'pathTestsInput=./tests/x.test.ts', path: 'tests/x.test.ts' },
    { command: 'gen-report', args: '', path: 'docs/features' },
    { command: 'gen-report', args: 'pathFeatureInput=./docs/x.feature', path: 'docs/x.feature' }
  ])(
    'missing file or folder',
    async ({ command, args, path: missingPath }) => {
      //@Given a project without tests and features
      expect(fs.readdirSync(cwd).sort()).toEqual(['jest.config.js', 'package.json']);

      //@When calling <command> with <args>
      const { status, output } = run(command, args);

      //@Then a short message names the missing <path>
      expect(output).toContain(`Can't find ${path.join(cwd, missingPath)}`);
      expect(output.trim().split('\n').length).toBeLessThan(5);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each(COMMANDS.map((command) => ({ command })))(
    'folders with other files',
    async ({ command }) => {
      //@Given folders that also have a README, a hidden file and a subfolder
      writeMath();
      ['docs/features', 'tests'].forEach((folder) => {
        write(`${folder}/.DS_Store`, 'x');
        write(`${folder}/README.md`, 'hello');
        write(`${folder}/a-subfolder/notes.txt`, 'hello');
      });

      //@When calling <command> with the folder
      const args = {
        'gen-test': ['pathGherkinInput=./docs/features', 'pathOutput=./out/'],
        'gen-doc': ['pathTestsInput=./tests', 'pathOutput=./out/'],
        'gen-comments': ['pathTestsInput=./tests', 'pathOutput=./out/'],
        'gen-report': ['pathTestsInput=./tests', 'pathFeatureInput=./docs/features', 'pathOutput=./out/']
      }[command];
      const { status, output } = run(command, ...(args ?? []));

      //@Then only the tests and feature files are used
      expect(fs.readdirSync(path.join(cwd, 'out'))).toHaveLength(1);

      //@Then the command succeeds
      expect(output).not.toContain('Error');
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test(
    'one invalid file in a folder',
    async () => {
      //@Given a folder with a valid and an invalid feature file
      write('docs/features/broken.feature', 'hello');
      write('docs/features/math.feature', MATH_FEATURE);

      //@When calling gen-test with the folder
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features');

      //@Then the tests of the valid file are generated
      expect(read('tests/math.test.ts')).toContain('test("add (docs/features/math.feature:');

      //@Then a short message names the invalid file
      expect(output).toContain('broken.feature');
      expect(output).toContain("got 'hello'");

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { command: 'gen-test', file: 'math.test.ts' },
    { command: 'gen-doc', file: 'math.feature' },
    { command: 'gen-comments', file: 'math.test.ts' }
  ])(
    'output is a folder',
    async ({ command, file }) => {
      //@Given an output folder
      writeMath();
      fs.mkdirSync(path.join(cwd, 'out'));

      //@When calling <command> with the folder as pathOutput
      const input =
        command === 'gen-test'
          ? 'pathGherkinInput=./docs/features/math.feature'
          : 'pathTestsInput=./tests/math.test.ts';
      const { status } = run(command, input, 'pathOutput=./out');
      expect(status).toBe(0);

      //@Then the output is <file> in that folder
      expect(fs.readdirSync(path.join(cwd, 'out'))).toEqual([file]);
    },
    TIMEOUT
  );

  test(
    'report output is a file',
    async () => {
      //@Given a file with the name of the output folder
      writeMath();
      write('out', 'x');

      //@When calling gen-report with the file as pathOutput
      const { status, output } = run('gen-report', 'pathOutput=./out');

      //@Then a short message says that it must be a folder
      expect(output).toContain(`${path.join(cwd, 'out')} is a file`);
      expect(output.trim().split('\n').length).toBeLessThan(5);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([{ content: '' }, { content: 'test("outside", () => {});' }, { content: 'describe(((' }])(
    'tests file without tests',
    async ({ content }) => {
      //@Given a tests file with only <content>, and a written feature file
      writeMath();
      write('tests/math.test.ts', content);

      //@When calling gen-doc
      const { status, output } = run('gen-doc');

      //@Then the feature file is not overwritten
      expect(read('docs/features/math.feature')).toBe(MATH_FEATURE);
      expect(output).toContain('math.test.ts');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each(COMMANDS.map((command) => ({ command })))(
    'help and unknown options',
    async ({ command }) => {
      //@Given a project with a written feature file
      writeMath();

      //@When calling <command> with --help
      const help = run(command, '--help');

      //@Then the options are listed and no file is changed
      expect(help.status).toBe(0);
      expect(help.output).toContain('Usage:');
      expect(help.output).toContain('pathOutput=');
      expect(read('docs/features/math.feature')).toBe(MATH_FEATURE);
      expect(fs.existsSync(path.join(cwd, 'docs/reports'))).toBe(false);

      //@When calling <command> with an unknown option
      const { output } = run(command, 'pathTypo=./x');

      //@Then a warning names the unknown option
      expect(output).toContain('Unknown option: pathTypo');
    },
    TIMEOUT
  );

  test.each([
    { style: 'a title in a variable', content: `test(name, () => { expect(1).toBe(1); });` },
    { style: 'an arrow function', content: `test('other', () => expect(1).toBe(1));` },
    { style: 'test.todo', content: `test.todo('other');` },
    { style: 'no test function', content: `test('other');` },
    {
      style: 'examples in a variable',
      content: `test.each(rows)('other', ({ a }) => { expect(a).toBe(1); });`
    },
    {
      style: 'examples in arrays',
      content: `test.each([[1, 1], [2, 2]])('other', (a, b) => { expect(a).toBe(b); });`
    },
    {
      style: 'a table of examples',
      content: 'test.each`a|b\n${1}|${1}\n`("other", ({ a, b }) => { expect(a).toBe(b); });'
    },
    {
      style: 'shorthand examples',
      content: `test.each([{ a: 1, b: 1 }, { name, b: 1 }])('other', ({ b }) => { expect(b).toBe(1); });`
    },
    { style: 'empty examples', content: `test.each([])('other', () => {});` },
    { style: 'a syntax error', content: `test('other', (` }
  ])(
    'every style of Jest tests',
    async ({ style, content }) => {
      //@Given a tests file with <style>
      write('docs/features/math.feature', MATH_FEATURE);
      write(
        'tests/math.test.ts',
        getTests(`${ADD_TEST}\n  ${content}`, `const name = 'other', rows = [{ a: 1 }];`)
      );

      //@When calling gen-doc, gen-comments, gen-test and gen-report
      const doc = run('gen-doc', 'pathTestsInput=./tests/math.test.ts', 'pathOutput=./out/math.feature');
      const comments = run('gen-comments', 'pathTestsInput=./tests/math.test.ts', 'pathOutput=./out/c.ts');
      const generated = run(
        'gen-test',
        'pathGherkinInput=./docs/features/math.feature',
        'pathOutput=./out/t.ts'
      );
      const report = run('gen-report');

      //@Then no command crashes
      expect([doc, comments, generated].map(({ status }) => status)).toEqual([0, 0, 0]);
      if (style === 'a syntax error') {
        [doc, comments, generated].forEach(({ output }) =>
          expect(output).toMatch(/^Warning: tests\/math\.test\.ts:\d+:\d+: /m)
        );
      }
      expect(read('out/math.feature')).toContain('Scenario: add');
      expect(read('out/t.ts')).toContain('expect(a + 1).toBe(2);');

      //@Then the scenario next to it is still reported as passed
      if (['a syntax error', 'no test function'].includes(style)) {
        // Jest can't run the file at all, and the report says so.
        expect(report.output).toContain('1 scenario (1 failed)');
      } else {
        expect(report.output).toContain('1 scenario (1 passed)');
      }
    },
    TIMEOUT
  );

  test(
    'failed example that cannot be told apart',
    async () => {
      //@Given a test with examples in a variable, where the second one fails
      write('docs/features/math.feature', MATH_FEATURE);
      write(
        'tests/math.test.ts',
        getTests(
          ADD_TEST.replace("test('add', ()", "test.each(rows)('add', ({ a })").replace('const a = 1;', ''),
          'const rows = [{ a: 1 }, { a: 5 }];'
        )
      );

      //@When calling gen-report
      const { status, output } = run('gen-report');

      //@Then the scenario is reported as failed
      expect(output).toContain('1 scenario (1 failed)');
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { style: 'text cells', table: '| word |\n| "hello world" |', expected: 'word: "hello world"' },
    { style: 'identifiers', table: '| word |\n| hello |', expected: 'word: hello' },
    { style: 'expressions', table: '| word |\n| [1, 2].length |', expected: 'word: [1, 2].length' },
    { style: 'empty cells', table: '| word |\n| |', expected: 'word: undefined' },
    { style: 'names with spaces', table: '| my key |\n| 1 |', expected: '"my key": myKey' },
    { style: 'names like keywords', table: '| class |\n| 1 |', expected: 'class: _class' },
    { style: 'names like numbers', table: '| 1st |\n| 1 |', expected: '"1st": _1st' },
    {
      style: 'several tables',
      table: '| word |\n| 1 |\n\nExamples:\n| word |\n| 2 |',
      expected: '{ word: 1 }, { word: 2 }'
    },
    {
      style: 'no rows',
      table: '| word |',
      expected: 'test("add (docs/features/math.feature:3)", async () =>'
    }
  ])(
    'every style of Gherkin examples',
    async ({ table, expected }) => {
      //@Given a feature file with <style>
      write(
        'docs/features/math.feature',
        `Feature: math\n\nScenario Outline: add\n  Given a number\n\nExamples:\n${table}\n`
      );

      //@When calling gen-test
      const { status } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');
      expect(status).toBe(0);

      //@Then the generated tests are valid and have <expected>
      const generated = read('tests/math.test.ts');
      expectValid(generated);
      expect(generated).toContain(expected);
    },
    TIMEOUT
  );

  test(
    'identifier that the tests do not have',
    async () => {
      //@Given a feature file with an identifier in its examples
      write(
        'docs/features/math.feature',
        'Feature: math\n\nScenario Outline: add\n  Given a number\n\nExamples:\n| a | b | c |\n| hello | undefined | Math |\n'
      );

      //@When calling jbgen testfile without a definition in the tests
      const { status, output } = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');
      expect(status).toBe(0);

      //@Then a warning names the identifier and how to write it as text
      const warnings = output.split('\n').filter((line) => line.startsWith('Warning'));
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('hello');
      expect(warnings[0]).toContain('"hello"');

      //@When calling jbgen testfile with a definition in the tests
      write('tests/math.test.ts', getTests(ADD_TEST, `const hello = 1;`));
      const defined = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');

      //@Then there is no warning
      expect(defined.output).not.toContain('Warning');
      expect(defined.output).toContain('a: hello');
    },
    TIMEOUT
  );

  test.each([{ command: 'gen-test' }, { command: 'gen-report' }])(
    'help explains the cells of the examples',
    async ({ command }) => {
      //@Given a user who does not know the rule for the cells
      //@When calling <command> with --help
      const { output } = run(command, '--help');

      //@Then the help says that they are JavaScript or JSON
      expect(output).toContain('JavaScript or JSON');
    },
    TIMEOUT
  );

  test.each([
    { cell: 'hello big world' },
    { cell: "it's" },
    { cell: 'a) + (b' },
    { cell: '007' },
    { cell: '1 // one' }
  ])(
    'cell that is not JavaScript or JSON',
    async ({ cell }) => {
      //@Given a feature file with <cell> in its examples
      write(
        'docs/features/math.feature',
        `Feature: math\n\nScenario Outline: add\n  Given a number\n\nExamples:\n| word |\n| ${cell} |\n`
      );

      //@When calling gen-test
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then a short message has the position and the text of the cell
      expect(output).toContain('docs/features/math.feature: (8:3)');
      expect(output).toContain(cell);
      expect(output.trim().split('\n').length).toBeLessThan(5);

      //@Then no tests file is created
      expect(fs.existsSync(path.join(cwd, 'tests'))).toBe(false);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'step text that ends a comment',
    async () => {
      //@Given a step with "*/" that another scenario already implements
      write('docs/features/math.feature', 'Feature: math\n\nScenario: new\n  Given a */ b\n');
      write('tests/math.test.ts', getTests(ADD_TEST.replace('a number', 'a */ b')));

      //@When calling jbgen testfile
      const { status, output } = run('jbgen', 'testfile', 'pathGherkinInput=./docs/features/math.feature');
      expect(status).toBe(0);

      //@Then the generated tests are valid
      expectValid(output);
      expect(output).toContain('test("new (docs/features/math.feature:');
    },
    TIMEOUT
  );

  test(
    'feature file without a Feature',
    async () => {
      //@Given an empty feature file
      write('docs/features/math.feature', '');

      //@When calling gen-test
      const { status, output } = run('gen-test', 'pathGherkinInput=./docs/features/math.feature');

      //@Then a short message names the feature file
      expect(output).toContain('math.feature');
      expect(output).not.toContain('undefined');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test(
    'project folder with a quote',
    async () => {
      //@Given a project in a folder with a quote in its name
      fs.rmSync(cwd, { recursive: true });
      createProject("it's-");
      writeMath();

      //@When calling gen-report
      const { status, output } = run('gen-report');

      //@Then the scenario is reported as passed
      expect(output).toContain('1 scenario (1 passed)');
      expect(status).toBe(0);
    },
    TIMEOUT
  );
});
