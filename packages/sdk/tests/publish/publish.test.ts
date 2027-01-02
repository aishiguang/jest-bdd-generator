import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from '@jest/globals';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FakeNpmRegistry } from './FakeNpmRegistry';
import {
  execAsync,
  loadWorkflow,
  runOrThrowAsync,
  runWorkflowAsync,
  RunOptions,
  RunResult,
  Workflow
} from './WorkflowRunner';

const PACKAGE_NAME = 'jest-bdd-generator';
const REPO_FOLDER = path.resolve(__dirname, '../../../..');
const CHANGES_FOLDER = `common/changes/${PACKAGE_NAME}`;

jest.setTimeout(10 * 60 * 1000);

describe('publish to npm automatically', () => {
  const registry = new FakeNpmRegistry(PACKAGE_NAME);
  let workflow: Workflow;
  let folder: string;
  let remote: string;
  let developer: string;
  let firstCommit: string;
  let startVersion: string;

  const git = async (...args: string[]): Promise<string> => await runOrThrowAsync('git', args, developer);

  /** What a merged pull request does: change files, and add a Rush change note. */
  async function mergeAsync(name: string, bump?: string, files: Record<string, string> = {}): Promise<void> {
    await git('pull', '--quiet', '--ff-only', 'origin', 'main');
    if (bump) {
      const changes = [{ packageName: PACKAGE_NAME, comment: `change from ${name}`, type: bump }];
      const note = JSON.stringify({ changes, packageName: PACKAGE_NAME }, undefined, 2);
      files = { ...files, [`${CHANGES_FOLDER}/${name}.json`]: note };
    }
    for (const [file, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(developer, file)), { recursive: true });
      fs.writeFileSync(path.join(developer, file), content);
    }
    await git('add', '.');
    await git('commit', '--quiet', '--allow-empty', '-m', name);
    await git('push', '--quiet', 'origin', 'main');
  }

  async function publishAsync(options: Partial<RunOptions> = {}): Promise<RunResult> {
    const sha = await runOrThrowAsync('git', ['rev-parse', 'main'], remote);
    return await runWorkflowAsync(workflow, {
      github: { repository: 'tiktok/jest-bdd-generator', ref: 'refs/heads/main', ref_name: 'main', sha },
      remote,
      folder: path.join(folder, 'runner'),
      baseEnvironment: {
        // Without the npm settings that npx and rushx pass on to this test
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name))),
        // The user-level npm settings. Rush ignores them and installs from the real registry.
        NPM_CONFIG_USERCONFIG: path.join(folder, 'user.npmrc')
      },
      idTokenEnvironment: registry.idTokenEnvironment,
      ...options
    });
  }

  async function readMainAsync(file: string): Promise<string> {
    return await runOrThrowAsync('git', ['show', `main:${file}`], remote);
  }

  async function readMainVersionAsync(): Promise<string> {
    return JSON.parse(await readMainAsync('packages/sdk/package.json')).version;
  }

  async function readTaggedVersionAsync(version: string): Promise<string | undefined> {
    const tag = `${PACKAGE_NAME}_v${version}:packages/sdk/package.json`;
    const { code, output } = await execAsync('git', ['show', tag], remote);
    return code === 0 ? JSON.parse(output).version : undefined;
  }

  function bumped(bump: string): string {
    const [major, minor, patch] = startVersion.split('.').map(Number);
    return {
      major: `${major + 1}.0.0`,
      minor: `${major}.${minor + 1}.0`,
      patch: `${major}.${minor}.${patch + 1}`
    }[bump]!;
  }

  function publishedVersions(): string[] {
    return registry.published.map((x) => x.version);
  }

  async function readTarballAsync(tarball: Buffer, file: string): Promise<string> {
    const tarballPath = path.join(folder, 'published.tgz');
    fs.writeFileSync(tarballPath, tarball);
    return await runOrThrowAsync('tar', ['-xOzf', tarballPath, `package/${file}`], folder);
  }

  beforeAll(async () => {
    // Git sets these for hooks, and they would point our commands at the real repository
    for (const name of Object.keys(process.env).filter((x) => x.startsWith('GIT_'))) {
      delete process.env[name];
    }
    workflow = loadWorkflow(path.join(REPO_FOLDER, '.github/workflows/publish.yaml'));
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-rehearsal-'));
    remote = path.join(folder, 'remote.git');
    developer = path.join(folder, 'developer');

    // The rehearsal must not depend on, or change, the settings of the person who runs it
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    process.env.GIT_CONFIG_GLOBAL = path.join(folder, 'gitconfig');
    fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[init]\n\tdefaultBranch = main\n');
    process.env.NO_PROXY = process.env.no_proxy = ['127.0.0.1', process.env.NO_PROXY]
      .filter(Boolean)
      .join(',');

    await registry.startAsync();
    fs.writeFileSync(path.join(folder, 'user.npmrc'), `registry=${registry.url}\nfetch-retries=0\n`);

    // Seed "main" with the files of this working copy, without its change notes
    fs.mkdirSync(developer);
    await runOrThrowAsync('git', ['init', '--quiet', '--bare', remote], folder);
    await git('init', '--quiet');
    await git('config', 'user.name', 'developer');
    await git('config', 'user.email', 'developer@example.com');
    await git('remote', 'add', 'origin', remote);
    const files = await runOrThrowAsync(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
      REPO_FOLDER
    );
    for (const file of files.split('\0').filter((x) => x && !x.startsWith('common/changes/'))) {
      if (fs.existsSync(path.join(REPO_FOLDER, file))) {
        fs.mkdirSync(path.dirname(path.join(developer, file)), { recursive: true });
        fs.copyFileSync(path.join(REPO_FOLDER, file), path.join(developer, file));
      }
    }
    await git('add', '.');
    await git('commit', '--quiet', '-m', 'seed');
    firstCommit = await git('rev-parse', 'HEAD');
    startVersion = JSON.parse(
      fs.readFileSync(path.join(developer, 'packages/sdk/package.json'), 'utf8')
    ).version;
  });

  beforeEach(async () => {
    registry.reset(startVersion);
    await git('reset', '--quiet', '--hard', firstCommit);
    await git('push', '--quiet', '--force', 'origin', 'HEAD:main');
    for (const tag of (await runOrThrowAsync('git', ['tag'], remote)).split('\n').filter(Boolean)) {
      await runOrThrowAsync('git', ['tag', '-d', tag], remote);
    }
  });

  afterAll(async () => {
    await registry.stopAsync();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  test('the workflow is safe to run on every merge', () => {
    //@Given the publish workflow in .github/workflows/publish.yaml
    const source = fs.readFileSync(path.join(REPO_FOLDER, '.github/workflows/publish.yaml'), 'utf8');

    //@Then it runs on every push to main and can also be started by hand
    expect(workflow.on).toEqual({ push: { branches: ['main'] }, workflow_dispatch: null });

    //@And only one release runs at a time, and a running release is never cancelled
    expect(workflow.concurrency).toEqual({ group: 'publish', 'cancel-in-progress': false });

    //@And no npm token is stored or used
    expect(source).not.toMatch(/NPM_AUTH_TOKEN|NODE_AUTH_TOKEN|secrets\.NPM/);
    const npmrc = fs.readFileSync(path.join(REPO_FOLDER, 'common/config/rush/.npmrc-publish'), 'utf8');
    expect(npmrc).not.toMatch(/^[^#\n]*_authToken/m);

    //@And only the job that uploads to npm can ask npm for a login
    expect(workflow.permissions).toEqual({ contents: 'read' });
    for (const job of Object.values(workflow.jobs)) {
      const uploads = job.steps.some((step) => /npm publish/.test(step.run ?? ''));
      expect(job.permissions?.['id-token']).toBe(uploads ? 'write' : undefined);
      expect(job['runs-on']).toBe('ubuntu-latest');
    }
  });

  test.each([{ bump: 'patch' }, { bump: 'major' }])(
    'publish when a change note is pending: $bump',
    async ({ bump }) => {
      //@Given main has a <bump> change note
      await mergeAsync('feature', bump);

      //@When the publish workflow runs
      const { jobs, log } = await publishAsync();

      //@Then the <bump> version is published to npm once
      const version = bumped(bump);
      expect({ log, jobs }).toEqual({ log, jobs: { pack: 'success', publish: 'success', tag: 'success' } });
      expect(publishedVersions()).toEqual([version]);
      const [{ tarball }] = registry.published;
      expect(JSON.parse(await readTarballAsync(tarball, 'package.json')).version).toBe(version);
      expect(await readTarballAsync(tarball, 'dist/lib/index.js')).not.toBe('');

      //@And main has the new version, the changelog and no change notes left
      expect(await readMainVersionAsync()).toBe(version);
      expect(await readMainAsync('packages/sdk/CHANGELOG.md')).toContain('change from feature');
      expect(await runOrThrowAsync('git', ['ls-tree', '-r', 'main', '--', CHANGES_FOLDER], remote)).toBe('');

      //@And the released commit is tagged
      expect(await readTaggedVersionAsync(version)).toBe(version);
    }
  );

  test.each([{ notes: 'no' }, { notes: 'none' }])(
    'skip publishing when there is nothing to release: $notes',
    async ({ notes }) => {
      //@Given main has <notes> change notes
      await mergeAsync('docs', notes === 'none' ? 'none' : undefined);

      //@When the publish workflow runs
      const { jobs, log } = await publishAsync();

      //@Then nothing is published to npm
      expect({ log, jobs }).toEqual({ log, jobs: { pack: 'success', publish: 'skipped', tag: 'skipped' } });
      expect(publishedVersions()).toEqual([]);

      //@And the version on main does not change
      expect(await readMainVersionAsync()).toBe(startVersion);
    }
  );

  test('recover when npm refuses the upload', async () => {
    //@Given main has a "patch" change note
    await mergeAsync('fix', 'patch');

    //@And npm refuses the upload
    registry.refuseUploads = true;

    //@When the publish workflow runs
    const failed = await publishAsync();

    //@Then the run fails and the version is not tagged
    const version = bumped('patch');
    expect(failed.jobs).toEqual({ pack: 'success', publish: 'failure', tag: 'skipped' });
    expect(await readMainVersionAsync()).toBe(version);
    expect(await readTaggedVersionAsync(version)).toBeUndefined();

    //@When npm accepts uploads again and the publish workflow runs
    registry.refuseUploads = false;
    const { jobs, log } = await publishAsync();

    //@Then the version that is already on main is published and tagged
    expect({ log, jobs }).toEqual({ log, jobs: { pack: 'success', publish: 'success', tag: 'success' } });
    expect(publishedVersions()).toEqual([version]);
    expect(await readMainVersionAsync()).toBe(version);
    expect(await readTaggedVersionAsync(version)).toBe(version);
  });

  test('stop when npm cannot be asked for the published versions', async () => {
    //@Given main has a "none" change note
    await mergeAsync('docs', 'none');

    //@And npm does not answer
    registry.down = true;

    //@When the publish workflow runs
    const { jobs } = await publishAsync();

    //@Then the run fails and nothing is published to npm
    expect(jobs).toEqual({ pack: 'failure', publish: 'skipped', tag: 'skipped' });
    expect(publishedVersions()).toEqual([]);
  });

  test('another merge lands during a release', async () => {
    //@Given main has a "patch" change note
    await mergeAsync('first', 'patch');

    //@When another commit with a "minor" change note is merged before the version bump
    let secondSha = '';
    const first = await publishAsync({
      beforeStepAsync: async (step) => {
        if (!secondSha && step.run?.includes('version --bump')) {
          await mergeAsync('second', 'minor', { 'packages/sdk/src/second.ts': 'export const second = 2;\n' });
          secondSha = await git('rev-parse', 'HEAD');
        }
      }
    });

    //@Then the release still succeeds and contains the other commit
    const succeeded = { pack: 'success', publish: 'success', tag: 'success' };
    expect(secondSha).not.toBe('');
    expect({ log: first.log, jobs: first.jobs }).toEqual({ log: first.log, jobs: succeeded });
    expect(publishedVersions()).toEqual([bumped('patch')]);
    expect(await readTarballAsync(registry.published[0].tarball, 'dist/lib/second.js')).toContain('second');

    //@When the publish workflow runs for the other commit
    const github = {
      repository: 'tiktok/jest-bdd-generator',
      ref: 'refs/heads/main',
      ref_name: 'main',
      sha: secondSha
    };
    const second = await publishAsync({ github });

    //@Then the "minor" version is published to npm
    expect({ log: second.log, jobs: second.jobs }).toEqual({ log: second.log, jobs: succeeded });
    expect(publishedVersions()).toEqual([bumped('patch'), bumped('minor')]);
  });

  test('a broken build does not release anything', async () => {
    //@Given main has a "patch" change note
    //@And the sdk does not build
    await mergeAsync('broken', 'patch', { 'packages/sdk/src/index.ts': 'export const = ;\n' });
    const before = await runOrThrowAsync('git', ['rev-parse', 'main'], remote);

    //@When the publish workflow runs
    const { jobs } = await publishAsync();

    //@Then the run fails and nothing is published to npm
    expect(jobs).toEqual({ pack: 'failure', publish: 'skipped', tag: 'skipped' });
    expect(publishedVersions()).toEqual([]);

    //@And main is unchanged
    expect(await runOrThrowAsync('git', ['rev-parse', 'main'], remote)).toBe(before);
  });
});
