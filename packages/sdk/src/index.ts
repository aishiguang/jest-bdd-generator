import { loadConfiguration, loadSupport, runCucumber /*, loadSources */ } from '@cucumber/cucumber/api';
import * as path from 'path';
import { createFeaturesTree, createTestsTree, getTestsPath, ITree, matchTests } from './path-rules';
import { setMatchedTests } from './jest-execute/matched-tests';

/** Cucumber reads each path as a glob, where `[id].test.tsx` has another meaning. */
function toGlob(fullPath: string): string {
  return fullPath.replace(/\[/g, '[[]');
}

/** The tests files to run for the features. The scenarios find their own tests file when they run. */
function findTests(features: ITree, tests: ITree): string[] {
  const matchedTests = matchTests(features, tests);
  const { testsOfFeatures, others } = matchedTests;
  setMatchedTests(matchedTests);

  const withoutTests = features.files.filter((file) => testsOfFeatures.get(file.path)?.length === 0);
  // A folder can also have tests with other names, and the scenarios are found by their titles.
  const isWholeTree = features.isFolder && features.root === features.givenFolder;
  const usedOthers = isWholeTree || (features.isFolder && withoutTests.length > 0) ? others : [];
  if (usedOthers.length === 0) {
    withoutTests.forEach((file) => {
      const [feature, expected] = [file.path, getTestsPath(file.path, tests.givenFolder, features.root)].map(
        (fullPath) => path.relative(process.cwd(), fullPath)
      );
      console.warn(`Warning: ${feature} has no tests. Its tests file can be ${expected}.`);
    });
  }
  const matched = features.files.flatMap((file) =>
    (testsOfFeatures.get(file.path) ?? []).map((match) => match.path)
  );
  return [...new Set([...matched, ...usedOthers])];
}

export async function runTests(options: {
  pathFeatureInput?: string;
  pathTestsInput?: string;
  pathOutput?: string;
  scenario?: string[];
}): Promise<boolean> {
  // load configuration from a particular file, and override a specific option
  const { runConfiguration } = await loadConfiguration();

  // load the support code upfront
  runConfiguration.support.requireModules = [
    path.join(__dirname, `./jest-execute/jest-ts-register${path.extname(__filename)}`)
  ];

  const features = options.pathFeatureInput ? createFeaturesTree(options.pathFeatureInput) : undefined;
  const tests = options.pathTestsInput ? createTestsTree(options.pathTestsInput) : undefined;

  if (tests) {
    runConfiguration.support.requirePaths = tests.files.map((file) => toGlob(file.path));
    runConfiguration.formats.files = {
      [`${path.basename(tests.isFolder ? tests.givenFolder : tests.files[0].path)}-report.html`]: 'html'
    };
  }
  if (features && options.pathFeatureInput) {
    runConfiguration.sources.paths =
      features.files.length > 0
        ? features.files.map((file) => toGlob(file.path))
        : [options.pathFeatureInput];
    if (!features.isFolder) {
      const featureBookName = path.basename(options.pathFeatureInput).replace(/\.feature$/, '');
      // overwrite report name from testpath
      runConfiguration.formats.files = {
        [`${featureBookName}-report.html`]: 'html'
      };
    }
    if (tests) {
      runConfiguration.support.requirePaths = findTests(features, tests).map(toGlob);
    }
  }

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

  if (options.pathOutput) {
    // The reports have the same folders as the features.
    const pathOutput = path.join(
      options.pathOutput,
      features ? path.relative(features.root, features.givenFolder) : ''
    );
    const filesFormats = runConfiguration.formats.files;
    runConfiguration.formats.files = {};
    Object.keys(filesFormats).forEach((key) => {
      const k = path.join(pathOutput, key);
      runConfiguration.formats.files[k] = filesFormats[key];
    });
  }
  if (runConfiguration.support.requirePaths?.length) {
    runConfiguration.support.requirePaths.push(
      path.join(__dirname, `./jest-execute/register-delegates${path.extname(__filename)}`)
    );
  }

  // Steps that are not implemented yet are pending in the report, but only failures fail the run.
  runConfiguration.runtime.strict = false;

  // const { plan } = await loadSources(runConfiguration.sources);
  // console.log(plan); return true;
  const support = await loadSupport(runConfiguration);

  // console.log(support); return true;
  // run cucumber, using the support code we loaded already

  const { success } = await runCucumber({ ...runConfiguration, support });
  return success;
}
