import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

export interface WorkflowStep {
  name?: string;
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, any>;
  env?: Record<string, string>;
}

export interface WorkflowJob {
  if?: string;
  needs?: string | string[];
  'runs-on': string;
  permissions?: Record<string, string>;
  outputs?: Record<string, string>;
  env?: Record<string, string>;
  steps: WorkflowStep[];
}

export interface Workflow {
  on: Record<string, any>;
  permissions?: Record<string, string>;
  concurrency?: { group: string; 'cancel-in-progress'?: boolean };
  defaults?: { run?: { shell?: string } };
  jobs: Record<string, WorkflowJob>;
}

export interface RunOptions {
  /** The "github" values that the workflow can read */
  github: Record<string, string>;
  /** The repository that actions/checkout clones */
  remote: string;
  /** Holds the checkout, which is reused between runs so that installs stay quick */
  folder: string;
  baseEnvironment: Record<string, string | undefined>;
  /** Added to the jobs that have the "id-token: write" permission */
  idTokenEnvironment: Record<string, string>;
  beforeStepAsync?: (step: WorkflowStep) => Promise<void>;
}

export interface RunResult {
  /** "success", "failure" or "skipped" for each job */
  jobs: Record<string, string>;
  log: string;
}

export function loadWorkflow(file: string): Workflow {
  return yaml.load(fs.readFileSync(file, 'utf8')) as Workflow;
}

export async function execAsync(
  command: string,
  args: string[],
  cwd: string,
  env: Record<string, string | undefined> = process.env
): Promise<{ code: number | null; output: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

export async function runOrThrowAsync(
  command: string,
  args: string[],
  cwd: string,
  env?: Record<string, string | undefined>
): Promise<string> {
  const { code, output } = await execAsync(command, args, cwd, env);
  if (code !== 0) {
    throw new Error(`"${command} ${args.join(' ')}" exited with ${code}:\n${output}`);
  }
  return output.trim();
}

/** Evaluates the small part of the GitHub expression language that our workflows use. */
function evaluate(expression: string, context: Record<string, any>): any {
  const source = expression
    .replace(/^\s*\$\{\{|\}\}\s*$/g, '')
    .replace(/'[^']*'|[a-z_][\w-]*(\.[\w-]+)+/gi, (token) => {
      if (token.startsWith("'")) {
        return token;
      }
      const value = token.split('.').reduce((parent, key) => parent?.[key], context as any);
      return JSON.stringify(value ?? '');
    });
  return new Function(`return (${source});`)();
}

function interpolate(text: string, context: Record<string, any>): string {
  return String(text).replace(/\$\{\{.*?\}\}/g, (match) => String(evaluate(match, context)));
}

/** Downloads the Node.js version that actions/setup-node would select, and returns its bin folder. */
async function setupNodeAsync(version: string, folder: string): Promise<string> {
  // The npm major that ships with each Node.js version
  const npmMajor = Number(version) >= 24 ? 11 : 10;
  const toolFolder = path.join(folder, `node-${version}`);
  if (!fs.existsSync(toolFolder)) {
    fs.mkdirSync(toolFolder, { recursive: true });
    fs.writeFileSync(path.join(toolFolder, 'package.json'), '{"private":true}');
    await runOrThrowAsync('npm', ['install', `node@${version}`, `npm@${npmMajor}`], toolFolder);
  }
  return path.join(toolFolder, 'node_modules', '.bin');
}

/**
 * Runs the real "run" scripts of a GitHub workflow on this computer, one job after the other, and
 * imitates the few official actions that we use. An unknown action is an error, not a silent pass.
 */
export async function runWorkflowAsync(workflow: Workflow, options: RunOptions): Promise<RunResult> {
  const result: RunResult = { jobs: {}, log: '' };
  const needs: Record<string, { outputs: Record<string, string>; result: string }> = {};
  const artifacts = path.join(options.folder, 'artifacts');
  fs.rmSync(artifacts, { recursive: true, force: true });

  for (const [jobName, job] of Object.entries(workflow.jobs)) {
    const context: Record<string, any> = {
      github: options.github,
      secrets: { BOT_ACCESS_TOKEN: 'bot-token' },
      needs,
      steps: {}
    };
    const blocked = ([] as string[]).concat(job.needs ?? []).some((name) => result.jobs[name] !== 'success');
    if (blocked || (job.if !== undefined && !evaluate(job.if, context))) {
      result.jobs[jobName] = 'skipped';
      needs[jobName] = { outputs: {}, result: 'skipped' };
      continue;
    }

    const workspace = path.join(options.folder, jobName);
    fs.mkdirSync(workspace, { recursive: true });
    let nodePath = '';
    result.jobs[jobName] = 'success';

    for (const step of job.steps) {
      if (step.if !== undefined && !evaluate(step.if, context)) {
        continue;
      }
      await options.beforeStepAsync?.(step);
      result.log += `\n##### ${jobName}: ${step.name ?? step.uses}\n`;

      const inputs: Record<string, string> = {};
      for (const [key, value] of Object.entries(step.with ?? {})) {
        inputs[key] = interpolate(value, context);
      }
      const action = step.uses?.replace(/@.*$/, '');

      if (action === 'actions/checkout') {
        await checkoutAsync(options.remote, workspace, inputs.ref || options.github.sha);
      } else if (action === 'actions/setup-node') {
        nodePath = await setupNodeAsync(inputs['node-version'], path.join(options.folder, 'tools'));
      } else if (action === 'actions/upload-artifact') {
        const source = path.join(workspace, inputs.path);
        const files = fs.readdirSync(path.dirname(source)).filter((x) => x.endsWith('.tgz'));
        if (path.basename(source) !== '*.tgz' || files.length === 0) {
          throw new Error(`Nothing to upload at ${inputs.path}`);
        }
        const target = path.join(artifacts, inputs.name);
        fs.mkdirSync(target, { recursive: true });
        files.forEach((x) => fs.copyFileSync(path.join(path.dirname(source), x), path.join(target, x)));
      } else if (action === 'actions/download-artifact') {
        const target = path.join(workspace, inputs.path ?? '.');
        fs.rmSync(target, { recursive: true, force: true });
        fs.mkdirSync(target, { recursive: true });
        const source = path.join(artifacts, inputs.name);
        fs.readdirSync(source).forEach((x) => fs.copyFileSync(path.join(source, x), path.join(target, x)));
      } else if (step.run !== undefined) {
        const outputFile = path.join(options.folder, 'github-output');
        fs.writeFileSync(outputFile, '');
        const env = {
          ...options.baseEnvironment,
          GITHUB_ACTIONS: 'true',
          GITHUB_OUTPUT: outputFile,
          PATH: [nodePath, options.baseEnvironment.PATH].filter(Boolean).join(path.delimiter)
        };
        const permissions = job.permissions ?? workflow.permissions;
        if (permissions?.['id-token'] === 'write') {
          Object.assign(env, options.idTokenEnvironment);
        }
        for (const [key, value] of Object.entries({ ...job.env, ...step.env })) {
          env[key] = interpolate(value, context);
        }
        // The flags GitHub uses when the workflow asks for "shell: bash", and when it does not
        const flags =
          workflow.defaults?.run?.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'];
        const script = interpolate(step.run, context);
        const { code, output } = await execAsync('bash', [...flags, '-c', script], workspace, env);
        result.log += output;
        if (step.id) {
          const outputs: Record<string, string> = {};
          for (const line of fs.readFileSync(outputFile, 'utf8').split('\n').filter(Boolean)) {
            const separator = line.indexOf('=');
            outputs[line.slice(0, separator)] = line.slice(separator + 1);
          }
          context.steps[step.id] = { outputs };
        }
        if (code !== 0) {
          result.jobs[jobName] = 'failure';
          break;
        }
      } else {
        throw new Error(`The rehearsal does not know the action "${step.uses}"`);
      }
    }

    const outputs: Record<string, string> = {};
    for (const [key, value] of Object.entries(job.outputs ?? {})) {
      outputs[key] = interpolate(value, context);
    }
    needs[jobName] = { outputs, result: result.jobs[jobName] };
  }

  return result;
}

/** Leaves a clean checkout of the ref. Only the installed dependencies survive from the last run. */
async function checkoutAsync(remote: string, workspace: string, ref: string): Promise<void> {
  const git = async (...args: string[]): Promise<string> => await runOrThrowAsync('git', args, workspace);
  if (!fs.existsSync(path.join(workspace, '.git'))) {
    await git('init', '--quiet');
    await git('remote', 'add', 'origin', remote);
  }
  // Like actions/checkout, this leaves out the tags
  await git('fetch', '--quiet', '--prune', '--no-tags', 'origin', '+refs/heads/*:refs/remotes/origin/*');
  for (const tag of (await git('tag')).split('\n').filter(Boolean)) {
    await git('tag', '-d', tag);
  }
  await git('checkout', '--quiet', '--force', '--detach', 'refs/remotes/origin/main');
  for (const branch of (await git('for-each-ref', '--format=%(refname:short)', 'refs/heads')).split('\n')) {
    if (branch) {
      await git('branch', '--quiet', '-D', branch);
    }
  }
  if (/^[0-9a-f]{40}$/.test(ref)) {
    await git('checkout', '--quiet', '--force', '--detach', ref);
  } else {
    await git('checkout', '--quiet', '--force', '-B', ref, `refs/remotes/origin/${ref}`);
  }
  await git('clean', '-ffdxq', '--exclude=node_modules', '--exclude=/common/temp');
  fs.rmSync(path.join(workspace, 'common', 'temp', 'artifacts'), { recursive: true, force: true });
}
