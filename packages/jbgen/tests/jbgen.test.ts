import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import * as child_process from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const JBGEN = path.join(__dirname, '../bin/jbgen.js');
const GEN_COMMANDS = ['gen-report', 'gen-test', 'gen-doc', 'gen-comments'];
const EXIT_CODE = 3;

describe('jbgen, the short name of jest-bdd-generator', () => {
  let project = '';

  beforeEach(() => {
    // Outside of this repository, so that the project does not find our jest-bdd-generator.
    project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jbgen-')));
    write('package.json', '{}');
  });

  afterEach(() => {
    fs.rmSync(project, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    const fullPath = path.join(project, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  /** Installs a jest-bdd-generator whose commands only print their name and their arguments. */
  function installFake(version: string, bins: string[]) {
    const root = 'node_modules/jest-bdd-generator';
    const bin = Object.fromEntries(bins.map((name) => [name, `bin/${name}.js`]));
    // Like 0.3.1, it exports neither its main file nor its package.json.
    const exports = { './lib/transpiler': './dist/lib/transpiler/index.js' };
    write(`${root}/package.json`, JSON.stringify({ name: 'jest-bdd-generator', version, bin, exports }));
    bins.forEach((name) =>
      write(
        `${root}/bin/${name}.js`,
        `const [, file, ...args] = process.argv;
        console.log(JSON.stringify({ ran: '${name}', name: require('path').basename(file, '.js'), args }));
        process.exitCode = ${EXIT_CODE};`
      )
    );
  }

  function jbgen(args: string[], folder = '.') {
    const cwd = path.join(project, folder);
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, [JBGEN, ...args], { cwd });
    return { status, stdout: `${stdout}`, output: `${stdout}${stderr}` };
  }

  test.each([
    { command: 'report', bin: 'gen-report' },
    { command: 'test', bin: 'gen-test' },
    { command: 'doc', bin: 'gen-doc' },
    { command: 'comments', bin: 'gen-comments' }
  ])('forward a command to a jest-bdd-generator before 1.0', async ({ command, bin }) => {
    //@Given a project that has jest-bdd-generator with only the gen-* commands
    installFake('0.3.1', GEN_COMMANDS);

    //@When running jbgen {command} with options
    const options = ['pathOutput=./a b.html', 'pathTestsInput=./tests'];
    const { status, stdout } = jbgen([command, ...options]);

    //@Then {bin} runs with the same options
    expect(JSON.parse(stdout)).toEqual({ ran: bin, name: bin, args: options });

    //@And jbgen exits with the exit code of that command
    expect(status).toBe(EXIT_CODE);
  });

  test.each([
    { args: ['report', 'pathOutput=./a.html'] },
    { args: ['report', '--help'] },
    { args: ['--help'] },
    { args: ['unknown'] },
    { args: [] }
  ])('forward everything to jest-bdd-generator 1.0 and later', async ({ args }) => {
    //@Given a project that has jest-bdd-generator with its own jbgen command
    installFake('1.0.0', ['jest-bdd-generator', 'jbgen', ...GEN_COMMANDS]);

    //@When running jbgen with {args}
    const { status, stdout } = jbgen(args);

    //@Then the jbgen command of jest-bdd-generator runs with {args}
    expect(JSON.parse(stdout)).toEqual({ ran: 'jbgen', name: 'jbgen', args });

    //@And jbgen exits with the exit code of that command
    expect(status).toBe(EXIT_CODE);
  });

  test.each([{ folder: '.' }, { folder: 'packages/app' }])(
    'the jest-bdd-generator of the project wins',
    async ({ folder }) => {
      //@Given a project that has its own jest-bdd-generator
      installFake('0.2.1', GEN_COMMANDS);
      fs.mkdirSync(path.join(project, folder), { recursive: true });

      //@When running jbgen report in {folder} of the project
      const { stdout } = jbgen(['report'], folder);

      //@Then the jest-bdd-generator of the project runs, not the one that came with jbgen
      expect(JSON.parse(stdout).ran).toBe('gen-report');
    }
  );

  test('a project without jest-bdd-generator', async () => {
    //@Given a project without jest-bdd-generator, with a feature and its tests
    write(
      'docs/features/math.feature',
      'Feature: math\n\nScenario: add numbers\n  Given a number\n  Then the sum is 2\n'
    );
    write(
      'tests/math.test.ts',
      `// @ts-nocheck
      describe('math', () => {
        test('add numbers', async () => {
          //@Given a number
          const num = 1;

          //@Then the sum is 2
          expect(num + 1).toBe(2);
        });
      });`
    );

    //@When running jbgen report
    const { output } = jbgen([
      'report',
      'pathFeatureInput=./docs/features/math.feature',
      'pathTestsInput=./tests/math.test.ts',
      'pathOutput=./docs/reports/math.html'
    ]);

    //@Then the jest-bdd-generator that came with jbgen writes the report
    expect(output).toContain('1 scenario (1 passed)');
    expect(fs.existsSync(path.join(project, 'docs/reports/math.html'))).toBe(true);
  }, 120000);

  test.each([
    { args: ['--help'], expected: 'report' },
    { args: ['-h'], expected: 'comments' },
    { args: ['report', '--help'], expected: 'pathFeatureInput' },
    { args: ['test', '-h'], expected: 'pathGherkinInput' }
  ])('help before 1.0', async ({ args, expected }) => {
    //@Given a project that has jest-bdd-generator with only the gen-* commands
    installFake('0.3.1', GEN_COMMANDS);

    //@When running jbgen with {args}
    const { status, stdout } = jbgen(args);

    //@Then the help shows {expected}
    expect(stdout).toContain('Usage: jbgen');
    expect(stdout).toContain(expected);
    expect(status).toBe(0);

    //@And no gen-* command runs
    expect(stdout).not.toContain('"ran"');
  });

  test.each([{ args: [] }, { args: ['unknown'] }, { args: ['toString'] }])(
    'no command or an unknown command before 1.0',
    async ({ args }) => {
      //@Given a project that has jest-bdd-generator with only the gen-* commands
      installFake('0.3.1', GEN_COMMANDS);

      //@When running jbgen with {args}
      const { status, output } = jbgen(args);

      //@Then the available commands are listed
      ['report', 'test', 'doc', 'comments'].forEach((name) => expect(output).toContain(`\n  ${name} `));

      //@And jbgen exits with an error code
      expect(status).toBe(1);
    }
  );

  test('a jest-bdd-generator that is too old for the command', async () => {
    //@Given a project that has jest-bdd-generator 0.1.0, which has no gen-comments
    installFake('0.1.0', ['gen-report', 'gen-test', 'gen-doc']);

    //@When running jbgen comments
    const { status, output } = jbgen(['comments']);

    //@Then the message says that jest-bdd-generator 0.1.0 has no such command
    expect(output).toContain('jest-bdd-generator 0.1.0');
    expect(output).toContain('gen-comments');

    //@And jbgen exits with an error code
    expect(status).toBe(1);
  });
});
