/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as child_process from 'node:child_process';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import * as ts from 'typescript';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const SDK_ROOT = path.join(__dirname, '..');
const DOCS = path.join(SDK_ROOT, '../website/docs');
const STORIES = path.join(DOCS, 'userStories');
const TIMEOUT = 120000;
const FEATURE = 'docs/features/plural.feature';

describe('user stories on the website', () => {
  let cwd = '';

  beforeEach(() => {
    fs.mkdirSync(path.join(SDK_ROOT, 'temp'), { recursive: true });
    cwd = fs.mkdtempSync(path.join(SDK_ROOT, 'temp', 'story-'));
    write('package.json', '{}');
    fs.mkdirSync(path.join(cwd, 'node_modules'));
    fs.symlinkSync(SDK_ROOT, path.join(cwd, 'node_modules/jest-bdd-generator'), 'dir');
    write(
      'jest.config.js',
      `module.exports = { transform: { '^.+\\\\.tsx?$': ['ts-jest', { diagnostics: false, isolatedModules: true }] } };\n`
    );
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function write(file: string, content: string) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), content);
  }

  function read(file: string): string {
    return fs.readFileSync(path.join(cwd, file)).toString();
  }

  /** Runs a line of a bash block. `npx jbgen` is the command of this version. */
  function run(line: string) {
    const [command, ...args] = line
      .replace(/^npx jbgen /, `node ${path.join(SDK_ROOT, 'bin/jbgen.js')} `)
      .split(' ');
    expect(command).toBe('node');
    const { status, stdout, stderr } = child_process.spawnSync(process.execPath, args, { cwd });
    return { status, output: `${stdout}${stderr}` };
  }

  /** Saves the blocks that have a file name, and runs the bash blocks. Returns the results of the commands. */
  function follow(story: string, isEnd: (line: string) => boolean = () => false, folder = STORIES) {
    const page = fs.readFileSync(path.join(folder, `${story}.md`)).toString();
    const results: ReturnType<typeof run>[] = [];
    for (const [, language, file, content] of page.matchAll(
      /^```(\w+)(?: title="([^"]+)")?\n(.*?)^```$/gms
    )) {
      if (file) {
        write(file, content);
      } else if (language === 'bash') {
        const lines = content.split('\n').filter((line) => line && !line.startsWith('npm install '));
        results.push(...lines.map(run));
        if (lines.some(isEnd)) {
          return results;
        }
      } else {
        // The other blocks show what the last command wrote.
        expect(content.trim()).toBe(read('docs/features/cart.feature').trim());
      }
    }
    return results;
  }

  test.each([
    { story: 'oneFeatureManyTeams', codes: [0, 0, 0] },
    { story: 'existingTests', codes: [0, 0, 0, 0] },
    { story: 'agents', codes: [0, 0, 0, 1, 0, 0] }
  ])(
    'following a story',
    async ({ story, codes }) => {
      //@Given a new project, and the story <story>
      expect(fs.existsSync(path.join(STORIES, `${story}.md`))).toBe(true);

      //@When saving its files and running its commands, in the order of the page
      const results = follow(story);

      //@Then the commands exit with <codes>
      const failed = results.filter(({ status }, i) => status !== codes[i]);
      expect(failed).toEqual([]);
      expect(results).toHaveLength(codes.length);
      const last = results[results.length - 1].output;
      expect(last).toContain('passed');
      expect(last).not.toMatch(/undefined|pending|failed/);
    },
    TIMEOUT
  );

  test(
    "comments that the story about existing tests doesn't write by hand",
    async () => {
      //@Given the tests of the story, with comments in the first test only
      const comment = '//@Given a cart with the prices 10 and 20\n';

      //@When calling the command of the story
      follow('existingTests', (line) => line.startsWith('npx jbgen comments '));

      //@Then the second test has the comment of the step that both tests share
      const [, second] = read('tests/cart.test.ts').split('test.each(');
      expect(second).toContain(comment);
    },
    TIMEOUT
  );

  test(
    'a wrong result in the shared table',
    async () => {
      //@Given the project at the end of the story about many teams
      follow('oneFeatureManyTeams');

      //@When the table gets a wrong result, and the tests are updated from it
      write(FEATURE, read(FEATURE).replace('"zero"', '"other"'));
      expect(run('node scripts/update-tests.mjs').status).toBe(0);

      //@Then the report fails, and names the row that is wrong
      const { status, output } = run('npx jbgen report');
      expect(status).toBe(1);
      expect(output).toContain('4 scenarios (1 failed, 3 passed)');
      expect(output).toContain('the form in Arabic is "other"');
    },
    TIMEOUT
  );

  test(
    'the table of the oracle page in the story',
    async () => {
      //@Given the page of the story about many teams
      follow('oneFeatureManyTeams');
      ['src/plural.ts', 'src/PluralOracle.tsx'].forEach((file) => {
        const compilerOptions = {
          jsx: ts.JsxEmit.React,
          module: ts.ModuleKind.CommonJS,
          esModuleInterop: true
        };
        write(file.replace(/tsx?$/, 'js'), ts.transpileModule(read(file), { compilerOptions }).outputText);
      });
      const { PluralOracle } = require(path.join(cwd, 'src/PluralOracle.js'));
      const element = document.body.appendChild(document.createElement('div'));
      const root = createRoot(element);
      act(() => root.render(React.createElement(PluralOracle)));

      //@When running and copying its table
      const writeText = jest.fn(async (_text: string) => {});
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const button = Array.from(element.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'copy'
      );
      await act(async () => {
        button!.click();
        await new Promise((resolve) => setTimeout(resolve, 100));
      });

      //@Then the copied rows are the ones of the feature file, without the outer pipes
      const cells = (line: string) => line.split('|').map((cell) => cell.trim());
      const copied = writeText.mock.calls[0][0].split('\n').map(cells);
      const rows = read(FEATURE)
        .split('\n')
        .filter((line) => line.startsWith('|'));
      expect(copied).toEqual(rows.map((line) => cells(line).slice(1, -1)));
      act(() => root.unmount());
    },
    TIMEOUT
  );

  test(
    'following the page about the first test',
    async () => {
      //@Given a new project, and the page about the first test
      const folder = path.join(DOCS, 'introduction');
      expect(fs.existsSync(path.join(folder, 'firstTest.md'))).toBe(true);

      //@When saving its files and running its commands, in the order of the page
      const results = follow('firstTest', undefined, folder);

      //@Then the report fails only after the new example is added, and passes at the end
      expect(results.map(({ status }) => status)).toEqual([0, 0, 1, 0, 0]);
      expect(results[1].output).toContain('2 scenarios (2 passed)');
      expect(results[4].output).toContain('3 scenarios (3 passed)');
    },
    TIMEOUT
  );
});
