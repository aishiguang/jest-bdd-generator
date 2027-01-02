import * as path from 'path';
import * as fs from 'fs';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';

/**
 * How features and tests find each other. The name of a file is its path inside of `./docs/features` or `./tests`.
 * Only a dot or a folder separates the parts of a name, so `math.round` and `math/round` are the same name. Two files
 * match when the parts of one name are the start of the other one: `math` matches `math.round`, and `log` never
 * matches `login`. See `docs/features/pathRules.feature`.
 */

export const FEATURE_EXTENSIONS = ['.feature'];
export const TESTS_EXTENSIONS = ['.test.ts', '.test.tsx'];

const EXTENSION = /(\.test\.tsx?|\.[^.]+)$/;

interface IFile {
  path: string;
  /** The parts of the name, from the root of the tree. */
  name: string[];
  /** The parts of the name, from the folder that was given to the command. */
  nameInGivenFolder: string[];
}

/** The files that a path stands for, and the folder that their names start from. */
export interface ITree {
  root: string;
  givenFolder: string;
  isFolder: boolean;
  /** The files of the given path. */
  files: IFile[];
}

/** A tests file, and how many parts its name has more or less than the name of the feature. */
export interface IMatch {
  path: string;
  distance: number;
}

export interface IMatchedTests {
  /** The tests files of each feature. */
  testsOfFeatures: Map<string, IMatch[]>;
  /** The tests files that don't belong to any feature by their name. */
  others: string[];
}

function isFolder(fullPath: string): boolean {
  return fs.statSync(fullPath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function isInside(folder: string, fullPath: string): boolean {
  const relative = path.relative(folder, fullPath);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/**
 * The files of a folder and its subfolders with one of the given extensions. The files of a folder come before the
 * ones of its subfolders. Hidden files and folders, and `node_modules`, are left out.
 */
export function listFiles(folder: string, extensions: string[]): string[] {
  const entries = fs
    .readdirSync(folder, { withFileTypes: true })
    .filter(({ name }) => !name.startsWith('.') && name !== 'node_modules');
  return [
    ...entries.filter(
      (entry) => !entry.isDirectory() && extensions.some((extension) => entry.name.endsWith(extension))
    ),
    ...entries.filter((entry) => entry.isDirectory())
  ].flatMap((entry) => {
    const fullPath = path.join(folder, entry.name);
    return entry.isDirectory() ? listFiles(fullPath, extensions) : [fullPath];
  });
}

/** The path of a file inside of a folder, without its extension: `math/round` for `tests/math/round.test.ts`. */
function getPathWithoutExtension(folder: string, file: string): string {
  return path.relative(folder, file).replace(EXTENSION, '');
}

function createFile(root: string, givenFolder: string, file: string): IFile {
  const getName = (folder: string): string[] =>
    getPathWithoutExtension(folder, file)
      .split(/[\\/.]+/)
      .filter(Boolean);
  return { path: file, name: getName(root), nameInGivenFolder: getName(givenFolder) };
}

/** The folder that the names start from: the default one, unless the path is outside of it. */
export function getRoot(fullPath: string, defaultFolder: string): string {
  if (isInside(defaultFolder, fullPath)) {
    return defaultFolder;
  }
  return isFolder(fullPath) ? fullPath : path.dirname(fullPath);
}

function createTree(fullPath: string, defaultFolder: string, extensions: string[]): ITree {
  const root = getRoot(fullPath, defaultFolder);
  const isPathFolder = isFolder(fullPath);
  const givenFolder = isPathFolder ? fullPath : path.dirname(fullPath);
  const paths = isPathFolder ? listFiles(fullPath, extensions) : [fullPath];
  return {
    root,
    givenFolder,
    isFolder: isPathFolder,
    files: paths.map((file) => createFile(root, givenFolder, file))
  };
}

export function getDefaultFeaturesFolder(): string {
  return path.join(process.cwd(), 'docs', 'features');
}

export function getDefaultTestsFolder(): string {
  return path.join(process.cwd(), 'tests');
}

/** @param root the folder that the names start from, when the path is inside of it. */
export function createFeaturesTree(pathFeatures: string, root: string = getDefaultFeaturesFolder()): ITree {
  return createTree(path.resolve(pathFeatures), root, FEATURE_EXTENSIONS);
}

export function createTestsTree(pathTests: string): ITree {
  return createTree(path.resolve(pathTests), getDefaultTestsFolder(), TESTS_EXTENSIONS);
}

function isStartOf(start: string[], name: string[]): boolean {
  return start.length <= name.length && start.every((part, i) => part === name[i]);
}

/** Whether a feature file has scenarios. One that can't be read may have them. */
export function hasScenarios(pathFeature: string): boolean {
  const parser = new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher());
  try {
    const { feature } = parser.parse(fs.readFileSync(pathFeature).toString());
    const children = feature?.children.flatMap((child) => child.rule?.children ?? [child]) ?? [];
    return children.some((child) => child.scenario);
  } catch {
    return true;
  }
}

/** Whether a feature only has a summary of the features below it, such as `math` above `math/round`. */
function isSummary(feature: IFile, features: IFile[]): boolean {
  const hasBranches = features.some(
    ({ name }) => name.length > feature.name.length && isStartOf(feature.name, name)
  );
  return hasBranches && !hasScenarios(feature.path);
}

/** Gives each tests file to the features with the closest name. */
function assignTests(
  features: IFile[],
  tests: IFile[],
  featureName: 'name' | 'nameInGivenFolder',
  testsName: 'name' | 'nameInGivenFolder',
  add: (feature: IFile, tests: IFile, distance: number) => void
): void {
  tests.forEach((file) => {
    const name = file[testsName];
    const shorter = features.filter((feature) => isStartOf(feature[featureName], name));
    const longest = Math.max(...shorter.map((feature) => feature[featureName].length));
    const closest =
      shorter.length > 0
        ? shorter.filter((feature) => feature[featureName].length === longest)
        : features.filter((feature) => isStartOf(name, feature[featureName]));
    closest.forEach((feature) => add(feature, file, Math.abs(feature[featureName].length - name.length)));
  });
}

/** Finds the tests files of the given features. */
export function matchTests(features: ITree, tests: ITree): IMatchedTests {
  const testsOfFeatures = new Map<string, IMatch[]>(features.files.map((file) => [file.path, []]));
  if (!tests.isFolder) {
    // One tests file was chosen, so its name doesn't matter.
    testsOfFeatures.forEach((matches) =>
      matches.push(...tests.files.map((file) => ({ path: file.path, distance: 0 })))
    );
    return { testsOfFeatures, others: [] };
  }

  const taken = new Set<string>();
  const add = (feature: IFile, file: IFile, distance: number): void => {
    taken.add(file.path);
    testsOfFeatures.get(feature.path)?.push({ path: file.path, distance });
  };
  // A feature that is not reported now can still have a closer name.
  const allFeatures = fs.existsSync(features.root)
    ? listFiles(features.root, FEATURE_EXTENSIONS).map((file) =>
        createFile(features.root, features.givenFolder, file)
      )
    : [];
  const summaries = new Set(
    allFeatures.filter((file) => isSummary(file, allFeatures)).map((file) => file.path)
  );
  assignTests(
    allFeatures.filter((file) => !summaries.has(file.path)),
    tests.files,
    'name',
    'name',
    add
  );

  // The given folder can also be where the tree starts, i.e. `./tests/unit` with the tests of `./docs/features`.
  (
    [
      ['name', 'nameInGivenFolder'],
      ['nameInGivenFolder', 'name'],
      ['nameInGivenFolder', 'nameInGivenFolder']
    ] as const
  ).forEach(([featureName, testsName]) => {
    const isSameName =
      (featureName === 'name' || features.root === features.givenFolder) &&
      (testsName === 'name' || tests.root === tests.givenFolder);
    if (!isSameName) {
      assignTests(
        features.files.filter(
          (file) => testsOfFeatures.get(file.path)?.length === 0 && !summaries.has(file.path)
        ),
        tests.files.filter((file) => !taken.has(file.path)),
        featureName,
        testsName,
        add
      );
    }
  });

  return {
    testsOfFeatures,
    others: tests.files.map((file) => file.path).filter((file) => !taken.has(file))
  };
}

/**
 * The tests file with the same path as a feature: `./tests/math/round.test.ts` for `./docs/features/math/round.feature`.
 * @param rootOfFeatures the folder that the name of the feature starts from.
 */
export function getTestsPath(
  pathFeature: string,
  pathTests: string = getDefaultTestsFolder(),
  rootOfFeatures: string = getDefaultFeaturesFolder()
): string {
  const feature = path.resolve(pathFeature);
  const fileName = `${getPathWithoutExtension(getRoot(feature, rootOfFeatures), feature)}.test.ts`;
  if (isInside(getDefaultTestsFolder(), pathTests)) {
    const inDefaultFolder = path.join(getDefaultTestsFolder(), fileName);
    if (isInside(pathTests, inDefaultFolder)) {
      return inDefaultFolder;
    }
  }
  return path.join(pathTests, fileName);
}
