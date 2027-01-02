import * as path from 'path';
import * as fs from 'fs';
import { TestGenerator } from '../gherkin-to-test';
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
import { formatPath } from './errors';
import { checkTests } from './from-source';
import { generateFiles, IGeneratedFile, warnAboutSyntaxErrors } from './generate-files';

export interface IGenTestOptions {
  /** Feature file, or a folder of them and its subfolders. Default: the feature of the first file in `./tests`. */
  pathGherkinInput?: string;
  /** Tests file, or a folder with the tests files of the feature. Default: `./tests`. */
  pathTestsInput?: string;
  /** Tests file or folder to write. By default a missing tests file is created, and an existing one is not changed. */
  pathOutput?: string;
}

type IFileOptions = IGenTestOptions & { pathGherkinInput: string };

function getDefaultOptions({ pathGherkinInput }: Partial<IFileOptions>): Partial<IFileOptions> {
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

function findTestsOfFeature(
  pathGherkinInput: string,
  folder: string,
  root: string
): { path: string; distance: number }[] {
  const { testsOfFeatures } = matchTests(createFeaturesTree(pathGherkinInput, root), createTestsTree(folder));
  return [...testsOfFeatures.values()].flat();
}

/**
 * Finds the tests files of a feature.
 * @returns `main` is the one to update or create, and `others` are the rest of the series or folder.
 */
function findTests(
  { pathTestsInput = getDefaultTestsFolder(), pathGherkinInput }: IFileOptions,
  root: string
): { main: string; others: string[] } {
  const exists = fs.existsSync(pathTestsInput);
  if (exists ? !fs.statSync(pathTestsInput).isDirectory() : path.extname(pathTestsInput) !== '') {
    // The other files of its series have the tests of the other scenarios.
    const folder = getDefaultTestsFolder();
    const series = fs.existsSync(folder) ? findTestsOfFeature(pathGherkinInput, folder, root) : [];
    const paths = series.map((file) => file.path);
    return {
      main: pathTestsInput,
      others: paths.includes(pathTestsInput) ? paths.filter((file) => file !== pathTestsInput) : []
    };
  }
  const defaultPath = getTestsPath(pathGherkinInput, pathTestsInput, root);
  if (!exists) {
    return { main: defaultPath, others: [] };
  }
  const tests = findTestsOfFeature(pathGherkinInput, pathTestsInput, root);
  const sameName = tests.filter(({ distance }) => distance === 0).map((file) => file.path);
  const main = sameName.includes(defaultPath) ? defaultPath : (sameName[0] ?? defaultPath);
  return { main, others: tests.map((file) => file.path).filter((file) => file !== main) };
}

/**
 * Generates the tests of a Gherkin feature file. It reuses the steps of all the tests files of the feature. The
 * `jbgen testfile` command calls this function. When a feature has several tests files, only one of them is generated, and
 * the result has a warning for each step that the tests in the other files don't have.
 * @returns the result for each feature file. It has no `content` when every scenario already has a
 * test, or when the feature has no scenarios.
 */
export async function genTest(options: IGenTestOptions = {}): Promise<IGeneratedFile[]> {
  return generateFiles<IFileOptions>(
    {
      execute: async (fileOptions, root, warn) => {
        const generator = new TestGenerator();
        const { main, others } = findTests(fileOptions, root);
        [main, ...others]
          .filter((file) => fs.existsSync(file))
          .forEach((file) => warnAboutSyntaxErrors(file, warn));
        const content = await generator.generateGherkin({
          pathGherkinInput: fileOptions.pathGherkinInput,
          pathTestsInput: main,
          pathOtherTests: others
        });
        const reason = checkTests(
          content,
          {
            generator,
            gherkinSource: fs.readFileSync(fileOptions.pathGherkinInput).toString(),
            name: formatPath(fileOptions.pathGherkinInput)
          },
          warn
        );
        generator.missingSteps.forEach(({ pathTests, title, step }) => {
          const file = formatPath(pathTests);
          warn(
            `the test "${title}" in ${file} does not have the step "${step}". ` +
              `To add it, use pathTestsInput=${file}`
          );
        });
        if (reason || !content) {
          return { reason };
        }
        return { content, pathOutput: fs.existsSync(main) ? undefined : main };
      },
      getDefaultOptions,
      inputs: {
        pathTestsInput: {
          extensions: TESTS_EXTENSIONS,
          defaultFolder: getDefaultTestsFolder(),
          acceptsFolder: true,
          isCreatable: true
        },
        pathGherkinInput: { extensions: FEATURE_EXTENSIONS, defaultFolder: getDefaultFeaturesFolder() }
      },
      output: {
        // JSX needs the extension of the existing tests file.
        getFileName: (name, fileOptions, root) =>
          `${name}.test${path.extname(findTests(fileOptions, root).main) === '.tsx' ? '.tsx' : '.ts'}`
      }
    },
    options
  );
}
