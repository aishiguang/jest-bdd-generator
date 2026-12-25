import { TestGenerator } from '../gherkin-to-test';

import { CommandError, run, warnAboutSyntaxErrors } from './adapter';
import { CELL_RULE } from '../example-cells';
import {
  createFeaturesTree,
  createTestsTree,
  FEATURE_EXTENSIONS,
  getDefaultFeaturesFolder,
  getDefaultTestsFolder,
  getTestsPath,
  listFiles,
  matchTests,
  TESTS_EXTENSIONS
} from '../path-rules';
import * as path from 'path';
import * as fs from 'fs';

type IOptions = Parameters<TestGenerator['generateGherkin']>[0] & { pathOutput?: string };

function getDefaultOptions({ pathGherkinInput }: Partial<IOptions>): Partial<IOptions> {
  const defaultFeatures = getDefaultFeaturesFolder();
  const pathTests = getDefaultTestsFolder();
  const [firstTestsFile] = fs.existsSync(pathTests) ? listFiles(pathTests, TESTS_EXTENSIONS) : [];
  if (pathGherkinInput || !firstTestsFile) {
    return { pathGherkinInput: defaultFeatures };
  }

  // `pathTestsInput` stays empty, because the feature can have more tests files than this one.
  const { testsOfFeatures } = fs.existsSync(defaultFeatures)
    ? matchTests(createFeaturesTree(defaultFeatures), createTestsTree(pathTests))
    : { testsOfFeatures: new Map<string, { path: string }[]>() };
  const [pathOfFeature] =
    [...testsOfFeatures].find(([, tests]) => tests.some((file) => file.path === firstTestsFile)) ?? [];
  const name = path.relative(pathTests, firstTestsFile).replace(/\.test\.tsx?$/, '');
  return { pathGherkinInput: pathOfFeature ?? path.join(defaultFeatures, `${name}.feature`) };
}

/**
 * Finds the tests files of a feature.
 * @returns `main` is the one to update or create, and `others` are the rest of the series or folder.
 */
function findTests(
  { pathTestsInput = getDefaultTestsFolder(), pathGherkinInput }: IOptions,
  root: string
): { main: string; others: string[] } {
  const exists = fs.existsSync(pathTestsInput);
  if (exists ? !fs.statSync(pathTestsInput).isDirectory() : path.extname(pathTestsInput) !== '') {
    return { main: pathTestsInput, others: [] };
  }
  const defaultPath = getTestsPath(pathGherkinInput, pathTestsInput, root);
  if (!exists) {
    return { main: defaultPath, others: [] };
  }
  const { testsOfFeatures } = matchTests(
    createFeaturesTree(pathGherkinInput, root),
    createTestsTree(pathTestsInput)
  );
  const tests = [...testsOfFeatures.values()].flat();
  const sameName = tests.filter(({ distance }) => distance === 0).map((file) => file.path);
  const main = sameName.includes(defaultPath) ? defaultPath : (sameName[0] ?? defaultPath);
  return { main, others: tests.map((file) => file.path).filter((file) => file !== main) };
}

async function execute(options: IOptions, root: string): Promise<string | undefined> {
  const generator = new TestGenerator();
  const { main, others } = findTests(options, root);
  [main, ...others].filter((file) => fs.existsSync(file)).forEach(warnAboutSyntaxErrors);
  const testingCode = await generator.generateGherkin({
    ...options,
    pathTestsInput: main,
    pathOtherTests: others
  });

  generator.unknownIdentifiers.forEach((name) =>
    console.warn(
      `Warning: the tests do not have the identifier ${name} from the Examples. ` +
        `Define or import it, or write "${name}" in the feature file if it is text.`
    )
  );
  if (testingCode === '') {
    const feature = path.relative(process.cwd(), options.pathGherkinInput);
    console.log(`Nothing to generate: every scenario of ${feature} has a test.`);
    return undefined;
  }
  if (!testingCode) {
    throw new CommandError('There is no Feature in this file.');
  }
  if (!options.pathOutput && !fs.existsSync(main)) {
    fs.mkdirSync(path.dirname(main), { recursive: true });
    fs.writeFileSync(main, testingCode);
    return `Generated ${main}`;
  }
  return testingCode;
}

void run<IOptions, string | undefined>({
  execute,
  getDefaultOptions,
  inputs: {
    pathTestsInput: {
      description: 'Tests file, or a folder with the tests files of the feature. Default: ./tests',
      extensions: TESTS_EXTENSIONS,
      defaultFolder: getDefaultTestsFolder(),
      acceptsFolder: true,
      isCreatable: true
    },
    pathGherkinInput: {
      description:
        'Feature file, or a folder of them and its subfolders. Default: the feature of the first file in ./tests',
      extensions: FEATURE_EXTENSIONS,
      defaultFolder: getDefaultFeaturesFolder()
    }
  },
  output: {
    description: 'Tests file or folder to write. Default: create the tests file, or print when it exists',
    // JSX needs the extension of the existing tests file.
    getFileName: (name, options, root) =>
      `${name}.test${path.extname(findTests(options, root).main) === '.tsx' ? '.tsx' : '.ts'}`
  },
  note: CELL_RULE
});
