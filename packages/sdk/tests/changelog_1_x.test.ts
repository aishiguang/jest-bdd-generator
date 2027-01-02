import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import * as child_process from 'node:child_process';
import * as ts from 'typescript';
import { DelegateJest } from '../src/jest-execute/delegate-jest';

const SDK_ROOT = path.join(__dirname, '..');
const RUSH_PNPM_CONFIG = path.join(SDK_ROOT, '../../common/config/rush/pnpm-config.json');
const packageJson = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, 'package.json')).toString());

const TIMEOUT = 120000;

const MATH_FEATURE = `Feature: math

Scenario: add numbers
  Given a number
  When adding 1
  Then the sum is 2
`;
const MATH_TEST = `import { describe, test, expect } from '@jest/globals';

describe('math', () => {
  test('add numbers', async () => {
    //@Given a number
    const num = 1;

    //@When adding 1
    const sum = num + 1;

    //@Then the sum is 2
    expect(sum).toBe(2);
  });
});
`;

describe('update to 1.x', () => {
  let cwd = '';

  beforeEach(() => {
    // Inside the package, so that the project resolves the same node_modules.
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp/project-'));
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

  function read(file: string) {
    return fs.readFileSync(path.join(cwd, file)).toString();
  }

  function runBin(bin: string, ...args: string[]) {
    const { status, stdout, stderr } = child_process.spawnSync(
      process.execPath,
      [path.join(SDK_ROOT, packageJson.bin[bin]), ...args],
      { cwd }
    );
    return { status, output: `${stdout}${stderr}`, stdout: `${stdout}`, stderr: `${stderr}` };
  }

  /** The steps of an HTML report, in order, each with the message of its result. */
  function readReport(file: string) {
    // The report escapes slashes in a way that is only valid in a script.
    const source = read(file).match(/CUCUMBER_MESSAGES = (\[.*?\]);?\s*<\/script>/s)?.[1] ?? '[]';
    const messages = vm.runInNewContext(source);
    return messages
      .filter((message) => message.testStepFinished)
      .map((message) => message.testStepFinished.testStepResult)
      .map(({ status, message }) => ({ status, message: message ?? '' }));
  }

  /** The step statuses, without the hook that runs before each scenario. */
  function stepStatuses(file: string) {
    return readReport(file)
      .slice(1)
      .map(({ status }) => status);
  }

  test('Node.js 20 or later', () => {
    //@Given the package.json of jest-bdd-generator
    const { engines } = packageJson;
    // The semver of npm, which reads the engines when a project installs the package.
    const npmRoot = child_process.execSync('npm root -g').toString().trim();
    const semver = require(path.join(npmRoot, 'npm/node_modules/semver'));

    //@Then its engines accept Node.js 20, 22, and 24 and later
    ['20.0.0', '20.19.0', '22.12.0', '24.0.0', '26.1.0'].forEach((version) =>
      expect([version, semver.satisfies(version, engines.node)]).toEqual([version, true])
    );

    //@And they do not accept Node.js 18 or 21
    ['18.20.3', '21.7.0'].forEach((version) =>
      expect([version, semver.satisfies(version, engines.node)]).toEqual([version, false])
    );
  });

  test(
    'npm audit',
    async () => {
      //@Given the project is updated to 1.x
      // npm's format nests the overrides that pnpm writes as "parent>child".
      const { config } = ts.parseConfigFileTextToJson(
        RUSH_PNPM_CONFIG,
        fs.readFileSync(RUSH_PNPM_CONFIG).toString()
      );
      const overrides = {};
      Object.entries(config.globalOverrides ?? {}).forEach(([key, version]) => {
        const [parent, child] = key.split('>');
        overrides[parent] = child ? { ...overrides[parent], [child]: version } : version;
      });
      // Jest is the choice of each project, so this uses the version that this repository is built with.
      const { devDependencies, peerDependencies, peerDependenciesMeta } = packageJson;
      const dependencies = { ...packageJson.dependencies };
      Object.keys(peerDependencies)
        .filter((name) => !peerDependenciesMeta[name]?.optional)
        .forEach((name) => {
          dependencies[name] = devDependencies[name];
        });
      write('package.json', JSON.stringify({ dependencies, overrides }));

      //@When running npm audit
      const npm = (...args: string[]) => child_process.spawnSync('npm', args, { cwd });
      const install = npm('install', '--package-lock-only', '--ignore-scripts');
      expect(install.stderr.toString()).not.toContain('npm error');
      const audit = JSON.parse(npm('audit', '--json').stdout.toString());

      //@Then there should be no vulnerabilities reported
      expect(Object.keys(audit.vulnerabilities)).toEqual([]);
    },
    TIMEOUT
  );

  test(
    'generate tests CLI without tests input specified',
    async () => {
      //@Given a pathGherkinInput in the CLI
      write('docs/features/math.feature', MATH_FEATURE);
      const args = ['pathGherkinInput=./docs/features/math.feature'];

      //@Given pathTestsInput is not specified
      expect(args.join()).not.toContain('pathTestsInput');

      //@When calling generate test API
      const { status, output } = runBin('gen-test', ...args);
      expect(output).not.toContain('Error');
      expect(status).toBe(0);

      //@Then default file name is the gherkin file name with .test.ts extension
      const testFile = 'tests/math.test.ts';

      //@Then the default path is ./tests/
      expect(fs.readdirSync(path.join(cwd, 'tests'))).toEqual(['math.test.ts']);

      //@When the default file does not exist
      // It was created by the command: `beforeEach` starts with no tests folder.
      const generated = read(testFile);

      //@Then tests will be generated with a blank template
      expect(generated).toMatch(/import \{[^}]*\btest\b[^}]*\} from ["']@jest\/globals["']/);
      expect(generated).toContain('//@Given a number');
      expect(generated).toContain('//@When adding 1');
      expect(generated).toContain('//@Then the sum is 2');
      expect(generated).toContain('TODO');

      //@Then the file should have properly wrapped around `describe()`
      expect(generated).toMatch(
        /\ndescribe\("math", \(\) => \{\n {2}test\("add numbers \(docs\/features\/math\.feature:\d+\)"[\s\S]+\n\}\);\n$/
      );
    },
    TIMEOUT
  );

  test.each([{ input: './tests/math.test.ts' }, { input: './tests' }])(
    'generate tests CLI when the specified tests do not exist',
    async ({ input }) => {
      //@Given a pathGherkinInput in the CLI
      write('docs/features/math.feature', MATH_FEATURE);

      //@Given pathTestsInput is <input>, which does not exist
      const args = ['pathGherkinInput=./docs/features/math.feature', `pathTestsInput=${input}`];
      expect(fs.existsSync(path.join(cwd, input))).toBe(false);

      //@When calling generate test API
      const { status, output } = runBin('gen-test', ...args);
      expect(output).not.toContain('Error');
      expect(status).toBe(0);

      //@Then a complete tests file is created at ./tests/math.test.ts
      expect(fs.readdirSync(path.join(cwd, 'tests'))).toEqual(['math.test.ts']);

      //@Then the file has the import and the outermost `describe()`
      expect(read('tests/math.test.ts')).toMatch(
        /^import \{[^}]*\btest\b[^}]*\} from "@jest\/globals";\n\ndescribe\("math", \(\) => \{\n {2}test\("add numbers \(docs\/features\/math\.feature:\d+\)"[\s\S]+\n\}\);\n$/
      );
    },
    TIMEOUT
  );

  test(
    'generate tests CLI when the default tests file exists',
    async () => {
      //@Given a pathGherkinInput in the CLI
      write(
        'docs/features/math.feature',
        `${MATH_FEATURE}\nScenario: add again\n  Given a number\n  Then it is new\n`
      );

      //@Given pathTestsInput is not specified
      const args = ['pathGherkinInput=./docs/features/math.feature'];

      //@Given the default file exists
      write('tests/math.test.ts', MATH_TEST);

      //@When calling generate test API
      const { status, output } = runBin('gen-test', ...args);
      expect(status).toBe(0);

      //@Then the steps are reused from the default file
      expect(output).toContain('expect(sum).toBe(2);');
      expect(output).toContain('test("add again (docs/features/math.feature:');

      //@Then the default file is not overwritten
      expect(read('tests/math.test.ts')).toBe(MATH_TEST);
    },
    TIMEOUT
  );

  test('generate simple tests without examples', async () => {
    //@Given a gherkin file with multiple scenarios without examples
    const feature = `${MATH_FEATURE}\nScenario: it's another one\n  Given a number\n  But it is odd\n`;
    write('docs/features/math.feature', feature);
    write('tests/math.test.ts', `describe('math', () => {\n  test('unrelated', () => {});\n});\n`);

    //@When calling generate test API
    const { status } = runBin(
      'gen-test',
      'pathGherkinInput=./docs/features/math.feature',
      'pathTestsInput=./tests/math.test.ts',
      'pathOutput=./out/math.test.ts'
    );
    expect(status).toBe(0);
    const generated = read('out/math.test.ts');

    //@Then the tests will be generated without test.each()
    expect(generated).toContain('test("add numbers (docs/features/math.feature:3)"');
    expect(generated).toContain(`test("it's another one (docs/features/math.feature:8)"`);
    expect(generated).toContain('//@Given it is odd');
    expect(generated).not.toContain('.each(');

    //@Then the testFn will not have parameters
    expect(generated).toContain('test("add numbers (docs/features/math.feature:3)", async () => {');
  });

  test.each([
    { Origin: 'N / 3', Escaped: 'N \\/ 3' },
    { Origin: 'a(b) and (c)', Escaped: 'a\\(b\\) and \\(c\\)' },
    { Origin: 'a literal {key}', Escaped: 'a literal \\{key\\}' },
    { Origin: 'C:\\temp', Escaped: 'C:\\\\temp' }
  ])(
    'reporting with gen-report API with special characters in step comments',
    async ({ Origin, Escaped }) => {
      //@Given a jest test file and matching gherkin file
      // The second row fails, to see that every row gets its own result.
      write(
        'docs/features/special.feature',
        `Feature: special

Scenario Outline: rows
  Given ${Origin} with <num>
  Then ${Origin} is <result>

Examples:
| num | result |
| 1 | 1 |
| -2.5 | 0 |
| 3 | 3 |
`
      );
      write(
        'tests/special.test.ts',
        `import { describe, test, expect } from '@jest/globals';
describe('special', () => {
  test.each([
    { num: 1, result: 1 },
    { num: -2.5, result: 0 },
    { num: 3, result: 3 }
  ])('rows', ({ num, result }) => {
    //@Given ${Origin} with <num>
    expect(typeof num).toBe('number');
    //@Then ${Origin} is <result>
    expect(num).toBe(result);
  });
});
`
      );

      //@When calling gen-report API
      const { output } = runBin(
        'gen-report',
        'pathTestsInput=./tests/special.test.ts',
        'pathFeatureInput=./docs/features/special.feature'
      );

      //@Then the generated steps comments <Origin> are properly formatted and escaped to <Escaped>
      expect(new DelegateJest('special.test.ts').sanitizeTitle(Origin).cucumberStepKey).toBe(Escaped);

      //@Then the report will be generated with the correct status for each step
      expect(output).toContain('3 scenarios (1 failed, 2 passed)');
      expect(output).toContain('6 steps (1 failed, 5 passed)');
      expect(output).toMatch(/Then .+ is 0/);
      expect(fs.existsSync(path.join(cwd, 'docs/reports/special-report.html'))).toBe(true);
    },
    TIMEOUT
  );

  test(
    'reporting with gen-report API and js-dom',
    async () => {
      //@Given a jest test file and matching gherkin file
      write(
        'docs/features/dom.feature',
        `Feature: dom\n\nScenario: page\n  Given a page\n  Then it has text\n`
      );
      write(
        'tests/dom.test.ts',
        `import { describe, test, expect } from '@jest/globals';
describe('dom', () => {
  test('page', () => {
    //@Given a page
    document.body.innerHTML = '<p>hi</p>';
    //@Then it has text
    expect(document.querySelector('p')?.textContent).toBe('hi');
  });
});
`
      );

      //@Given js-dom is enabled
      write(
        'jest.config.js',
        `module.exports = {
  testEnvironment: 'jsdom',
  transform: { '^.+\\\\.ts$': ['ts-jest', { diagnostics: false }] }
};`
      );
      // The js-dom environment only works with the Jest version that the project installed it for.
      write(
        'node_modules/jest/index.js',
        `const jest = require(${JSON.stringify(require.resolve('jest'))});
exports.runCLI = (...args) => {
  console.log('running the Jest of the project');
  return jest.runCLI(...args);
};`
      );

      //@When calling gen-report API
      const { status, output } = runBin(
        'gen-report',
        'pathTestsInput=./tests/dom.test.ts',
        'pathFeatureInput=./docs/features/dom.feature'
      );

      //@Then delegate call to jest should not fail due to 'testEnvironmentOptions'
      expect(output).toContain('running the Jest of the project');
      expect(output).not.toContain('testEnvironmentOptions');

      //@Then the report will be generated with the correct status for each step
      expect(stepStatuses('docs/reports/dom-report.html')).toEqual(['PASSED', 'PASSED']);
      expect(status).toBe(0);
    },
    TIMEOUT
  );

  test.each([
    {
      reason: 'the test file throws',
      testCode: `throw new Error('broken on load');\n`,
      message: 'broken on load'
    },
    { reason: 'the config is invalid', config: `throw new Error('bad config');`, message: 'bad config' },
    {
      reason: 'no test is found',
      config: `module.exports = { testMatch: ['**/nothing.js'], transform: { '^.+\\\\.ts$': 'ts-jest' } };`,
      message: 'Jest has no result'
    }
  ])(
    'reporting with gen-report fails',
    async ({ testCode = '', config, message }) => {
      //@Given a jest test file and matching gherkin file
      write('docs/features/math.feature', MATH_FEATURE);
      write('tests/math.test.ts', `${testCode}${MATH_TEST}`);

      //@When calling gen-report API
      if (config) {
        write('jest.config.js', config);
      }
      const { status } = runBin(
        'gen-report',
        'pathTestsInput=./tests/math.test.ts',
        'pathFeatureInput=./docs/features/math.feature'
      );

      //@When the delegate call to jest fails
      const results = readReport('docs/reports/math-report.html');

      //@Then the test report should be generated with an error status
      const failed = results.filter((result) => result.status === 'FAILED');
      expect(failed).toHaveLength(1);
      expect(failed[0].message).toContain(message);
      expect(results.filter((result) => result.status === 'PENDING')).toEqual([]);

      //@Then the command should exit with an error code
      expect(status).toBe(1);
    },
    TIMEOUT
  );

  test.each([
    { command: 'jbgen', subcommand: 'report', expected: '1 scenario (1 passed)' },
    { command: 'jbgen', subcommand: 'doc', expected: 'Feature: math' },
    { command: 'jbgen', subcommand: 'testfile', expected: 'describe(' },
    { command: 'jbgen', subcommand: 'comments', expected: '//@Given a number' },
    { command: 'jest-bdd-generator', subcommand: 'report', expected: '1 scenario (1 passed)' },
    { command: 'jest-bdd-generator', subcommand: 'doc', expected: 'Feature: math' },
    { command: 'jest-bdd-generator', subcommand: 'testfile', expected: 'describe(' },
    { command: 'jest-bdd-generator', subcommand: 'comments', expected: '//@Given a number' }
  ])(
    'unified CLI entry',
    async ({ command, subcommand, expected }) => {
      //@Given a project that uses jest-bdd-generator
      write('docs/features/math.feature', MATH_FEATURE);
      write('tests/math.test.ts', MATH_TEST);

      //@When running <command> with <subcommand>
      const args = {
        report: ['pathTestsInput=./tests/math.test.ts', 'pathFeatureInput=./docs/features/math.feature'],
        doc: ['pathTestsInput=./tests/math.test.ts', 'pathOutput=./out/generated'],
        testfile: ['pathGherkinInput=./docs/features/math.feature', 'pathOutput=./out/generated'],
        comments: ['pathTestsInput=./tests/math.test.ts', 'pathOutput=./out/generated']
      }[subcommand];
      const { status, output } = runBin(command, subcommand, ...(args ?? []));
      expect(status).toBe(0);

      //@Then the output has <expected>
      const generated = subcommand === 'report' ? '' : read('out/generated');
      expect(`${output}${generated}`).toContain(expected);
    },
    TIMEOUT
  );

  test.each([{ command: 'jbgen' }, { command: 'jest-bdd-generator' }])(
    'unified CLI entry with an unknown subcommand',
    async ({ command }) => {
      //@Given a project that uses jest-bdd-generator
      write('docs/features/math.feature', MATH_FEATURE);

      //@When running <command> with an unknown subcommand
      const { status, output } = runBin(command, 'unknown');

      //@Then the available subcommands are listed
      ['report', 'doc', 'testfile', 'comments'].forEach((subcommand) => {
        expect(output).toMatch(new RegExp(`^\\s+${subcommand}\\s`, 'm'));
      });

      //@And the command should exit with an error code
      expect(status).toBe(1);
    }
  );

  test('jbgen test is not a subcommand', async () => {
    //@Given a project that uses jest-bdd-generator
    write('docs/features/math.feature', MATH_FEATURE);

    //@When running jbgen test with a feature file
    const { status, output } = runBin('jbgen', 'test', 'pathGherkinInput=./docs/features/math.feature');

    //@Then no tests file is written
    expect(fs.existsSync(path.join(cwd, 'tests/math.test.ts'))).toBe(false);

    //@And the output says that test is unknown, and lists testfile
    expect(output).toContain('Unknown command: test');
    expect(output).toMatch(/^\s+testfile\s/m);

    //@And the command should exit with an error code
    expect(status).toBe(1);
  });

  test.each([
    { command: 'jbgen', usage: 'Usage: jbgen report' },
    { command: 'jest-bdd-generator', usage: 'Usage: jest-bdd-generator report' }
  ])('help of the unified CLI entry', async ({ command, usage }) => {
    //@Given a project that uses jest-bdd-generator
    write('docs/features/math.feature', MATH_FEATURE);

    //@When running <command> with --help, and its subcommand report with --help
    const help = runBin(command, '--help');
    const helpOfReport = runBin(command, 'report', '--help');

    //@Then the first help lists the subcommands, and says that jbgen is short for jest-bdd-generator
    expect(help.output).toMatch(/^\s+report\s/m);
    expect(help.output).toContain('jbgen is short for jest-bdd-generator');

    //@And the second help shows <usage> and the options of report
    expect(helpOfReport.output).toContain(`${usage} [option=value ...]`);
    expect(helpOfReport.output).toContain('pathFeatureInput=');
    expect([help.status, helpOfReport.status]).toEqual([0, 0]);
  });

  test.each([
    { old: 'gen-report', new: 'jbgen report' },
    { old: 'gen-doc', new: 'jbgen doc' },
    { old: 'gen-test', new: 'jbgen testfile' },
    { old: 'gen-comments', new: 'jbgen comments' }
  ])(
    'old command names',
    async ({ old: oldName, new: newName }) => {
      //@Given a project that uses jest-bdd-generator
      write('docs/features/math.feature', MATH_FEATURE);
      write('tests/math.test.ts', MATH_TEST);

      //@When running <old> and <new> with the same options
      const args =
        {
          'gen-report': ['pathFeatureInput=./docs/features/math.feature'],
          'gen-test': ['pathGherkinInput=./docs/features/math.feature']
        }[oldName] ?? [];
      const old = runBin(oldName, ...args);
      const current = runBin('jbgen', ...newName.split(' ').slice(1), ...args);

      //@Then both have the same standard output and exit code
      const withoutTimes = (text: string) => text.replace(/\d+m[\d.]+s/g, '');
      expect(withoutTimes(old.stdout)).toBe(withoutTimes(current.stdout));
      expect([old.status, current.status]).toEqual([0, 0]);

      //@And only <old> warns that it will be removed, and says to run <new>
      expect(old.stderr).toContain(
        `Warning: ${oldName} will be removed in a later version. Run ${newName} instead, with the same options.\n`
      );
      expect(old.stdout).not.toContain('will be removed');
      expect(current.output).not.toContain('will be removed');
    },
    TIMEOUT
  );

  test(
    'old command names keep their exit code',
    async () => {
      //@Given a project with a test that fails
      write('docs/features/math.feature', MATH_FEATURE);
      write('tests/math.test.ts', MATH_TEST.replace(/toBe\(.*?\)/, 'toBe(-1)'));

      //@When running gen-report
      const { status, stdout, stderr } = runBin('gen-report');

      //@Then the command should exit with an error code
      expect(status).toBe(1);
      expect(stdout).toContain('1 scenario (1 failed)');

      //@And the warning is only in the standard error
      expect(stderr).toContain('gen-report will be removed');
      expect(stdout).not.toContain('gen-report will be removed');
    },
    TIMEOUT
  );

  test.each([
    { version: '24.9.0' },
    { version: '25.5.4' },
    { version: '26.6.3' },
    { version: '27.5.1' },
    { version: '28.1.3' },
    { version: '29.0.0' },
    { version: '30.0.0' }
  ])('updating to 1.x in a project with an older Jest', async ({ version }) => {
    //@Given a project that uses Jest <version>
    const toNumber = (v: string): number =>
      v.split('.').reduce((total, part) => total * 1000 + Number(part), 0);

    //@When updating jest-bdd-generator to 1.x
    const range = packageJson.peerDependencies.jest.match(/^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/);
    expect(range).not.toBeNull();

    //@Then the project can keep its Jest version
    // npm refuses to install the update when the version is out of the peer range.
    expect(toNumber(version)).toBeGreaterThanOrEqual(toNumber(range[1]));
    expect(toNumber(version)).toBeLessThan(toNumber(range[2]));
  });
});
