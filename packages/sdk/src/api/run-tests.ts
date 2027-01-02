import { loadConfiguration, loadSupport, runCucumber /*, loadSources */ } from '@cucumber/cucumber/api';
import * as fs from 'fs';
import * as path from 'path';
import { assertExists, isFolder } from './generate-files';
import { formatPath, InputError } from './errors';
import {
  createFeaturesTree,
  createTestsTree,
  getDefaultFeaturesFolder,
  getDefaultTestsFolder,
  getTestsPath,
  hasScenarios,
  ITree,
  matchTests
} from '../path-rules';
import { getOutline } from '../jest-execute/feature-outline';
import { skipDividerLines } from '../divider-lines';
import {
  getCodeLocations,
  getRealPath,
  IFeatureScenario,
  setFeatureScenarios,
  setMatchedTests,
  setTestsFiles
} from '../jest-execute/matched-tests';
import { ITestsSummary, TestsSummaryCollector } from './tests-summary';
import { Writable } from 'stream';

/** Cucumber reads each path as a glob, where `[id].test.tsx` has another meaning. */
function toGlob(fullPath: string): string {
  return fullPath.replace(/\[/g, '[[]');
}

/**
 * Node.js runs a file only the first time that it is required. The steps are registered when these files run, so they
 * have to run again in each call of `runTests`.
 */
function forgetModules(files: string[]): void {
  files.forEach((file) => {
    delete require.cache[getRealPath(file)];
  });
}

/** The Gherkin parser that Cucumber uses, which can be another copy than the one of this package. */
function loadGherkinOfCucumber(): typeof import('@cucumber/gherkin') {
  const cucumberFolder = path.dirname(require.resolve('@cucumber/cucumber/api'));
  const streams = require.resolve('@cucumber/gherkin-streams', { paths: [cucumberFolder] });
  return require(require.resolve('@cucumber/gherkin', { paths: [path.dirname(streams)] }));
}

/** Reads the scenarios of the feature files, with their examples filled in. */
function readScenarios(featureFiles: string[]): IFeatureScenario[] {
  const gherkin = loadGherkinOfCucumber();
  let id = 0;
  const newId = (): string => String(id++);
  return featureFiles.flatMap((file) => {
    try {
      const parser = new gherkin.Parser(
        new gherkin.AstBuilder(newId),
        new gherkin.GherkinClassicTokenMatcher()
      );
      const document = parser.parse(fs.readFileSync(file).toString());
      return gherkin.compile(document, file, newId).map((pickle) => ({
        name: pickle.name,
        outlineTitle: getOutline(document, pickle).title,
        steps: pickle.steps.map(({ text }) => text)
      }));
    } catch {
      // Cucumber reads the file again, and reports the mistake.
      return [];
    }
  });
}

/** The tests files to run for the features. The scenarios find their own tests file when they run. */
function findTests(features: ITree, tests: ITree): string[] {
  const matchedTests = matchTests(features, tests);
  const { testsOfFeatures, others } = matchedTests;
  setMatchedTests(matchedTests);

  const withoutTests = features.files.filter(
    (file) => testsOfFeatures.get(file.path)?.length === 0 && hasScenarios(file.path)
  );
  // A folder can also have tests with other names, and the scenarios are found by their titles.
  const isWholeTree = features.isFolder && features.root === features.givenFolder;
  const usedOthers = isWholeTree || (features.isFolder && withoutTests.length > 0) ? others : [];
  if (usedOthers.length === 0) {
    withoutTests.forEach((file) => {
      const [feature, expected] = [file.path, getTestsPath(file.path, tests.givenFolder, features.root)].map(
        formatPath
      );
      console.warn(`Warning: ${feature} has no tests. Its tests file can be ${expected}.`);
    });
  }
  const matched = features.files.flatMap((file) =>
    (testsOfFeatures.get(file.path) ?? []).map((match) => match.path)
  );
  return [...new Set([...matched, ...usedOthers])];
}

export interface IRunTestsOptions {
  /** Feature file, or a folder of them and its subfolders. Default: `./docs/features`. */
  pathFeatureInput?: string;
  /** Tests file, or a folder of them and its subfolders. Default: `./tests`. */
  pathTestsInput?: string;
  /** Folder of the report. Default: `./docs/reports`. */
  pathOutput?: string;
  /** Titles of the scenarios to run. Default: all of them. */
  scenario?: string[];
}

/** The last call of `runTests`. Cucumber keeps the steps in one global list, so only one call can run at a time. */
let lastRun: Promise<unknown> = Promise.resolve();

/**
 * Runs the tests of the features, and writes a Cucumber style HTML report. The `jbgen report` command calls this
 * function. A call waits until the calls before it have ended.
 * @returns whether no scenario failed.
 * @throws {InputError} when an option is not valid.
 */
export async function runTests(options: IRunTestsOptions = {}): Promise<boolean> {
  return (await runInTurn(options, false)).success;
}

/**
 * Runs the tests like `runTests`, and returns a summary of the results instead of printing the progress of Cucumber. The
 * `jbgen report --json` command prints it. The HTML report is written as well.
 * @returns the counts of the scenarios and steps, and where each failure is in the feature files and the tests.
 * @throws {InputError} when an option is not valid.
 */
export async function runTestsWithSummary(options: IRunTestsOptions = {}): Promise<ITestsSummary> {
  return runInTurn(options, true);
}

function runInTurn(options: IRunTestsOptions, isQuiet: boolean): Promise<ITestsSummary> {
  const run = lastRun.then(() => runTestsNow(options, isQuiet));
  lastRun = run.catch(() => undefined);
  return run;
}

/** A path from the folder of the command, with forward slashes. */
function toRelativePath(file: string): string {
  return path.relative(process.cwd(), path.resolve(file)).split(path.sep).join('/');
}

/** Drops what Cucumber prints, so that only the summary is in the output. */
function createSilentStream(): Writable {
  return new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    }
  });
}

async function runTestsNow(options: IRunTestsOptions, isQuiet: boolean): Promise<ITestsSummary> {
  const pathFeatureInput = path.resolve(options.pathFeatureInput || getDefaultFeaturesFolder());
  const pathTestsInput = path.resolve(options.pathTestsInput || getDefaultTestsFolder());
  const reportsFolder = path.resolve(options.pathOutput || './docs/reports');
  assertExists('pathFeatureInput', pathFeatureInput);
  assertExists('pathTestsInput', pathTestsInput);
  if (fs.existsSync(reportsFolder) && !isFolder(reportsFolder)) {
    throw new InputError(`${reportsFolder} is a file. pathOutput must be a folder.`);
  }

  // load configuration from a particular file, and override a specific option
  const { runConfiguration } = await loadConfiguration();

  const features = createFeaturesTree(pathFeatureInput);
  const tests = createTestsTree(pathTestsInput);

  runConfiguration.sources.paths =
    features.files.length > 0 ? features.files.map((file) => toGlob(file.path)) : [pathFeatureInput];
  const testsFiles = findTests(features, tests);
  const reportName = features.isFolder
    ? path.basename(tests.isFolder ? tests.givenFolder : tests.files[0].path)
    : path.basename(pathFeatureInput).replace(/\.feature$/, '');
  runConfiguration.formats.files = { [`${reportName}-report.html`]: 'html' };

  if (options.scenario) {
    runConfiguration.sources.names = options.scenario;

    const reportNameWithScenario: {
      [key: string]: 'html';
    } = {};
    Object.keys(runConfiguration.formats.files).forEach((key) => {
      reportNameWithScenario[`${path.basename(key)}-${options.scenario}.html`] = 'html';
    });

    runConfiguration.formats.files = reportNameWithScenario;
  }

  // The reports have the same folders as the features.
  const pathOutput = path.join(reportsFolder, path.relative(features.root, features.givenFolder));
  const filesFormats = runConfiguration.formats.files;
  runConfiguration.formats.files = {};
  Object.keys(filesFormats).forEach((key) => {
    runConfiguration.formats.files[path.join(pathOutput, key)] = filesFormats[key];
  });

  const [delegateJest, registerDelegates] = ['delegate-jest', 'register-delegates'].map((name) =>
    path.join(__dirname, `../jest-execute/${name}${path.extname(__filename)}`)
  );
  // Load the support code upfront. It reads the tests files.
  setTestsFiles(testsFiles);
  runConfiguration.support.requirePaths = testsFiles.length > 0 ? [toGlob(registerDelegates)] : [];
  forgetModules([delegateJest, registerDelegates]);

  // Steps that are not implemented yet are pending in the report, but only failures fail the run.
  runConfiguration.runtime.strict = false;

  // Cucumber reads the feature files itself, and has no option for another parser.
  const undo = skipDividerLines(loadGherkinOfCucumber().GherkinClassicTokenMatcher.prototype);
  try {
    setFeatureScenarios(readScenarios(features.files.map((file) => file.path)));
    getCodeLocations().clear();
    const support = await loadSupport(runConfiguration);
    const collector = new TestsSummaryCollector();
    // run cucumber, using the support code we loaded already
    const { success } = await runCucumber(
      { ...runConfiguration, support },
      isQuiet ? { stdout: createSilentStream() } : {},
      collector.onMessage
    );
    const locations = new Map(
      [...getCodeLocations()].map(([id, location]) => [
        id,
        { ...location, file: toRelativePath(location.file) }
      ])
    );
    const reports = Object.keys(runConfiguration.formats.files).map(toRelativePath);
    return collector.getSummary(success, reports, locations, toRelativePath);
  } finally {
    undo();
  }
}
