import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';
import * as ts from 'typescript';

const SDK_ROOT = path.join(__dirname, '..');
const TIMEOUT = 60000;

function getTests(feature: string, ...scenarios: string[]) {
  return `import { describe, test, expect } from '@jest/globals';

describe('${feature}', () => {
${scenarios
  .map(
    (scenario) => `  test('${scenario}', () => {
    //@Given the input of ${scenario}
    const input = 1;

    //@Then the output of ${scenario}
    expect(input).toBe(1);
  });`
  )
  .join('\n\n')}
});
`;
}

function getFeature(feature: string, ...scenarios: string[]) {
  return `Feature: ${feature}

${scenarios
  .map((name) => `Scenario: ${name}\n  Given the input of ${name}\n  Then the output of ${name}\n`)
  .join('\n')}`;
}

describe('the SDK does everything that the commands do', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = createProject();
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  /** A project where `jest-bdd-generator` can be imported by its name. */
  function createProject() {
    const folder = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'api-'));
    fs.mkdirSync(path.join(folder, 'node_modules'));
    fs.symlinkSync(SDK_ROOT, path.join(folder, 'node_modules/jest-bdd-generator'), 'junction');
    write('package.json', '{}', folder);
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] } };`,
      folder
    );
    return folder;
  }

  function write(file: string, content: string, folder = cwd) {
    const fullPath = path.join(folder, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  /** Two features: math has a series and a folder of tests, and one scenario of text has no test. */
  function writeTree(folder = cwd) {
    write('docs/features/math.feature', getFeature('math', 'round', 'floor', 'ceil'), folder);
    write('docs/features/deep/text.feature', getFeature('text', 'trim', 'split'), folder);
    write('tests/math.round.test.ts', getTests('math', 'round'), folder);
    write('tests/math/floor.test.ts', getTests('math', 'floor'), folder);
    write('tests/math/more/ceil.test.ts', getTests('math', 'ceil'), folder);
    write('tests/deep/text.trim.test.ts', getTests('text', 'trim'), folder);
  }

  function runNode(args: string[], folder = cwd) {
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, args, { cwd: folder });
    return { status, stdout: stdout.toString(), stderr: stderr.toString() };
  }

  /** Calls the SDK in a process of its own, because it depends on the working directory. */
  function callSdk(method: string, options: object = {}, folder = cwd) {
    // It has to be a file: the workers of Jest would run the code of `node -e` again.
    write(
      'call.cjs',
      `const sdk = require('jest-bdd-generator');
const save = (value) => require('fs').writeFileSync('result.json', JSON.stringify(value));
sdk.${method}(${JSON.stringify(options)}).then(
  (result) => save({ result }),
  (error) => save({ error: { message: error.message, files: error.files } })
);`,
      folder
    );
    const { stdout, stderr } = runNode(['call.cjs'], folder);
    fs.rmSync(path.join(folder, 'call.cjs'));
    const resultFile = path.join(folder, 'result.json');
    if (!fs.existsSync(resultFile)) {
      throw new Error(stderr);
    }
    const output = JSON.parse(fs.readFileSync(resultFile).toString());
    fs.rmSync(resultFile);
    return { ...output, printed: `${stdout}${stderr}` };
  }

  /** Runs code that calls the SDK several times in one process, and reads the value that it returns. */
  function runScript(code: string) {
    write(
      'script.cjs',
      `const { runTests } = require('jest-bdd-generator');
const fs = require('fs');
const run = async () => { ${code} };
run().then((result) => fs.writeFileSync('result.json', JSON.stringify(result)));`
    );
    const { stdout, stderr } = runNode(['script.cjs']);
    const resultFile = path.join(cwd, 'result.json');
    if (!fs.existsSync(resultFile)) {
      throw new Error(stderr);
    }
    return { result: JSON.parse(fs.readFileSync(resultFile).toString()), printed: `${stdout}${stderr}` };
  }

  /** The files of the project and their content, without the packages it has installed. */
  function readFiles(folder = cwd): Record<string, string> {
    const list = (parent: string): string[] =>
      fs.readdirSync(path.join(folder, parent), { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(parent, entry.name);
        if (entry.name === 'node_modules') {
          return [];
        }
        return entry.isDirectory() ? list(file) : [file];
      });
    return Object.fromEntries(
      list('').map((file) => [file, fs.readFileSync(path.join(folder, file)).toString()])
    );
  }

  test.each([
    { entry: 'jest-bdd-generator', name: 'runTests' },
    { entry: 'jest-bdd-generator', name: 'genDoc' },
    { entry: 'jest-bdd-generator', name: 'genTest' },
    { entry: 'jest-bdd-generator', name: 'genComments' },
    { entry: 'jest-bdd-generator', name: 'JestToGherkin' },
    { entry: 'jest-bdd-generator', name: 'TestGenerator' },
    { entry: 'jest-bdd-generator', name: 'TestGeneratorFromSource' },
    { entry: 'jest-bdd-generator/lib/transpiler', name: 'Transpile' },
    { entry: 'jest-bdd-generator/lib/jest-to-gherkin', name: 'JestToGherkin' },
    { entry: 'jest-bdd-generator/lib/gherkin-to-test', name: 'TestGeneratorFromSource' },
    { entry: 'jest-bdd-generator/UI/TestGeneration', name: 'TestGeneration' },
    { entry: 'jest-bdd-generator/UI/TestOracle', name: 'TestOracle' },
    { entry: 'jest-bdd-generator/UI/TestStory', name: 'TestStory' }
  ])(
    'import the package in every kind of project',
    async ({ entry, name }) => {
      //@Given a project that has the package installed
      write('required.cjs', `console.log(typeof require('${entry}').${name});`);
      write('imported.mjs', `import { ${name} } from '${entry}';\nconsole.log(typeof ${name});`);

      //@When loading <entry> with require() and with import
      const required = runNode(['required.cjs']);
      const imported = runNode(['imported.mjs']);

      //@Then both have <name>
      expect(required).toEqual({ status: 0, stdout: 'function\n', stderr: '' });
      expect(imported).toEqual({ status: 0, stdout: 'function\n', stderr: '' });
    },
    TIMEOUT
  );

  test.each([{ moduleResolution: 'node' }, { moduleResolution: 'node16' }])(
    'TypeScript finds the types',
    async ({ moduleResolution }) => {
      //@Given a project with "moduleResolution" <moduleResolution>
      const { options } = ts.convertCompilerOptionsFromJson(
        {
          moduleResolution,
          module: moduleResolution === 'node' ? 'commonjs' : 'node16',
          target: 'es2020',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          esModuleInterop: true,
          types: []
        },
        cwd
      );

      //@When compiling a file that imports each entry of the package
      write(
        'index.ts',
        `import { runTests, genDoc, genTest, genComments } from 'jest-bdd-generator';
import { Transpile } from 'jest-bdd-generator/lib/transpiler';
import { JestToGherkin } from 'jest-bdd-generator/lib/jest-to-gherkin';
import { TestGeneratorFromSource } from 'jest-bdd-generator/lib/gherkin-to-test';
import { TestGeneration } from 'jest-bdd-generator/UI/TestGeneration';
import { TestOracle } from 'jest-bdd-generator/UI/TestOracle';
import { TestStory } from 'jest-bdd-generator/UI/TestStory';
export { runTests, genDoc, genTest, Transpile, TestGeneratorFromSource, TestGeneration, TestOracle, TestStory };
export const code: Promise<(string | undefined)[]> = genComments().then((files) => files.map((f) => f.content));
export const wrong: number = new JestToGherkin().generateComments();
`
      );
      const program = ts.createProgram([path.join(cwd, 'index.ts')], options);
      const errors = ts
        .getPreEmitDiagnostics(program)
        .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '));

      //@Then the only error is the wrong type in that file
      expect(errors).toEqual([`Type 'string' is not assignable to type 'number'.`]);
    },
    TIMEOUT
  );

  test(
    'the documentation imports entries that exist',
    async () => {
      //@Given the README and the documents of the website
      const website = path.join(SDK_ROOT, '../website/docs');
      const files = [
        path.join(SDK_ROOT, 'README.md'),
        ...fs
          .readdirSync(website, { recursive: true })
          .map((file) => path.join(website, String(file)))
          .filter((file) => /\.mdx?$/.test(file))
      ];

      //@When reading the names and the entries that their examples import
      const imports = files.flatMap((file) =>
        [
          ...fs
            .readFileSync(file)
            .toString()
            .matchAll(/import \{([^}]+)\} from '(jest-bdd-generator[^']*)'/g)
        ].flatMap(([, names, entry]) => names.split(',').map((name) => ({ name: name.trim(), entry })))
      );
      const { stdout } = runNode([
        '-e',
        `${JSON.stringify(imports)}.forEach(({ name, entry }) => {
          try { if (!require(entry)[name]) console.log(entry, 'has no', name); } catch (e) { console.log(e.message); }
        });`
      ]);

      //@Then the package has all of them
      expect(imports.length).toBeGreaterThan(5);
      expect(stdout).toBe('');
    },
    TIMEOUT
  );

  test(
    'generate tests in a browser without HTTPS',
    async () => {
      //@Given an environment without crypto.randomUUID
      const setup = `Object.defineProperty(globalThis, 'crypto', { value: {} });`;

      //@When generating tests with TestGeneratorFromSource
      const { stdout, stderr } = runNode([
        '-e',
        `${setup}
        const { TestGeneratorFromSource } = require('jest-bdd-generator/lib/gherkin-to-test');
        const generator = new TestGeneratorFromSource();
        const steps = generator.compileKnownStepsFromSource('');
        console.log(generator.generateJestFromGherkin(steps, ${JSON.stringify(getFeature('math', 'round'))}));`
      ]);

      //@Then the tests have the scenario
      expect(stderr).toBe('');
      expect(stdout).toContain('test("round"');
    },
    TIMEOUT
  );

  test.each([{ option: 'pathFeatureInput' }, { option: 'pathTestsInput' }])(
    'runTests does not accept a missing path',
    async ({ option }) => {
      //@Given a project with a feature and its tests
      writeTree();

      //@When calling runTests with a missing <option>
      const { error } = callSdk('runTests', { [option]: './missing/math.file' });

      //@Then it throws an error with the path
      expect(error?.message).toContain('missing/math.file');
      expect(error?.message).toContain(option);
    },
    TIMEOUT
  );

  test(
    'runTests finds the tests by the path rules',
    async () => {
      //@Given a feature with a series and a folder of tests
      writeTree();
      fs.rmSync(path.join(cwd, 'docs/features/deep'), { recursive: true });
      fs.rmSync(path.join(cwd, 'tests/deep'), { recursive: true });

      //@When calling runTests without options
      const { result, printed } = callSdk('runTests');

      //@Then all the scenarios pass and the report is in ./docs/reports
      expect(printed).toContain('3 scenarios (3 passed)');
      expect(result).toBe(true);
      expect(fs.readdirSync(path.join(cwd, 'docs/reports'))).toEqual(['tests-report.html']);
    },
    TIMEOUT
  );

  test(
    'call runTests again after the code changes',
    async () => {
      //@Given a script that calls runTests, makes a test fail, and calls runTests again
      write('docs/features/math.feature', getFeature('math', 'round'));
      write('tests/math.test.ts', getTests('math', 'round'));
      const script = `
        const first = await runTests();
        const code = fs.readFileSync('tests/math.test.ts').toString();
        fs.writeFileSync('tests/math.test.ts', code.replace('toBe(1)', 'toBe(2)'));
        return [first, await runTests()];`;

      //@When running the script
      const { result, printed } = runScript(script);

      //@Then the first call resolves to true, and the second one to false
      expect(result).toEqual([true, false]);
      expect(printed).toContain('2 steps (2 passed)');
      expect(printed).toContain('2 steps (1 failed, 1 passed)');

      //@And no step is undefined
      expect(printed).not.toContain('undefined');
    },
    TIMEOUT
  );

  test(
    'call runTests for one feature after the other',
    async () => {
      //@Given two features with their own tests
      write('docs/features/math.feature', getFeature('math', 'round', 'floor'));
      write('tests/math.test.ts', getTests('math', 'round', 'floor'));
      write('docs/features/text.feature', getFeature('text', 'trim'));
      write('tests/text.test.ts', getTests('text', 'trim'));

      //@When one process calls runTests for each of them
      const { result, printed } = runScript(`
        const first = await runTests({ pathFeatureInput: './docs/features/math.feature' });
        return [first, await runTests({ pathFeatureInput: './docs/features/text.feature' })];`);

      //@Then both calls resolve to true, and have only the scenarios of their feature
      expect(result).toEqual([true, true]);
      expect(printed).toContain('2 scenarios (2 passed)');
      expect(printed).toContain('1 scenario (1 passed)');
    },
    TIMEOUT
  );

  test(
    'call runTests before the last call has ended',
    async () => {
      //@Given two features, where only the tests of the first one fail
      write('docs/features/math.feature', getFeature('math', 'round'));
      write('tests/math.test.ts', getTests('math', 'round').replace('toBe(1)', 'toBe(2)'));
      write('docs/features/text.feature', getFeature('text', 'trim'));
      write('tests/text.test.ts', getTests('text', 'trim'));

      //@When one process calls runTests for both at the same time
      const { result, printed } = runScript(`
        return Promise.all(['math', 'text'].map((name) =>
          runTests({ pathFeatureInput: './docs/features/' + name + '.feature' })
        ));`);

      //@Then the first call resolves to false, and the second one to true
      expect(result).toEqual([false, true]);
      expect(printed).toContain('2 steps (1 failed, 1 passed)');
      expect(printed).toContain('2 steps (2 passed)');

      //@And no step is undefined
      expect(printed).not.toContain('undefined');
    },
    TIMEOUT
  );

  test.each([
    { method: 'genDoc', command: 'gen-doc', options: { pathTestsInput: './tests' } },
    {
      method: 'genDoc',
      command: 'gen-doc',
      options: { pathTestsInput: './tests/math', pathOutput: './out/' }
    },
    { method: 'genTest', command: 'gen-test', options: { pathGherkinInput: './docs/features' } },
    {
      method: 'genTest',
      command: 'gen-test',
      options: { pathGherkinInput: './docs/features', pathOutput: './out/' }
    },
    {
      method: 'genComments',
      command: 'gen-comments',
      options: { pathTestsInput: './tests', pathOutput: './out/' }
    }
  ])(
    'the SDK and the command have the same result',
    async ({ method, command, options }) => {
      //@Given two copies of a project with a tree of features and tests
      const copy = createProject();
      writeTree();
      writeTree(copy);
      const before = Object.keys(readFiles());

      //@When calling <method> in one copy and <command> in the other one, with <options>
      const { error } = callSdk(method, options);
      const { status } = runNode(
        [
          path.join(SDK_ROOT, `bin/${command}.js`),
          ...Object.entries(options).map(([name, value]) => `${name}=${value}`)
        ],
        copy
      );
      const [ofSdk, ofCommand] = [readFiles(), readFiles(copy)];
      fs.rmSync(copy, { recursive: true, force: true });

      //@Then both copies have the same files
      expect(error).toBeUndefined();
      expect(status).toBe(0);
      expect(ofSdk).toEqual(ofCommand);
      expect(Object.keys(ofSdk).length).toBeGreaterThan(before.length);
    },
    TIMEOUT
  );

  test(
    'the SDK returns the generated code',
    async () => {
      //@Given a tests file
      write('tests/math.test.ts', getTests('math', 'round'));
      const before = readFiles();

      //@When calling genComments without pathOutput
      const { result, printed } = callSdk('genComments', { pathTestsInput: './tests/math.test.ts' });

      //@Then the result has the code and the path of the tests, and nothing is written
      expect(result).toEqual([
        {
          pathInput: path.join(cwd, 'tests/math.test.ts'),
          content: getTests('math', 'round'),
          warnings: []
        }
      ]);
      expect(printed).toBe('');
      expect(readFiles()).toEqual(before);
    },
    TIMEOUT
  );

  test(
    'genTest reuses all the tests files of a feature',
    async () => {
      //@Given a feature where one scenario of the series has no test
      writeTree();

      //@When calling genTest with the feature
      const { result } = callSdk('genTest', { pathGherkinInput: './docs/features/deep/text.feature' });

      //@Then only the scenario without a test is generated
      expect(result).toHaveLength(1);
      expect(result[0].pathOutput).toBe(path.join(cwd, 'tests/deep/text.test.ts'));
      expect(result[0].content).toContain('"split (docs/features/deep/text.feature:');
      expect(result[0].content).not.toMatch(/"trim[" ]/);
    },
    TIMEOUT
  );

  test(
    'the SDK returns the warnings',
    async () => {
      //@Given a tests file with a syntax error
      const source = getTests('math', 'round').replace('const input = 1;', 'const input = ;');
      write('tests/math.test.ts', source);

      //@When calling genComments, and transpiling the same code with JestToGherkin
      const { result, printed } = callSdk('genComments', { pathTestsInput: './tests/math.test.ts' });
      const { stdout } = runNode([
        '-e',
        `const { JestToGherkin } = require('jest-bdd-generator/lib/jest-to-gherkin');
        const transpiler = new JestToGherkin();
        transpiler.transpile(${JSON.stringify(source)}, { fileName: 'math.test.ts' });
        console.log(JSON.stringify(transpiler.syntaxErrors));`
      ]);

      //@Then both have the position of the syntax error
      expect(result[0].warnings).toEqual([
        `${path.join('tests', 'math.test.ts')}:6:19: Expression expected.`
      ]);
      expect(JSON.parse(stdout)).toEqual(['6:19: Expression expected.']);

      //@And genComments prints nothing
      expect(printed).toBe('');
    },
    TIMEOUT
  );

  test(
    'a file that fails does not stop the other ones',
    async () => {
      //@Given a folder with a tests file without tests and a valid one
      write('tests/empty.test.ts', 'export {};\n');
      write('tests/math.test.ts', getTests('math', 'round'));

      //@When calling genDoc with the folder
      const { error } = callSdk('genDoc', { pathTestsInput: './tests' });

      //@Then it throws an error that names the first file
      expect(error?.message).toContain(path.join('tests', 'empty.test.ts'));
      expect(error?.message).not.toContain('math.test.ts');

      //@And the error has the result of the valid file, which is written
      const feature = path.join(cwd, 'docs/features/math.feature');
      expect(error?.files.map((file) => file.pathOutput)).toEqual([feature]);
      expect(fs.readFileSync(feature).toString()).toContain('Scenario: round');
    },
    TIMEOUT
  );
});
