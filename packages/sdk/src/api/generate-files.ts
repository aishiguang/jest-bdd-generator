import * as path from 'path';
import * as fs from 'fs';
import { getDefaultTestsFolder, getRoot, listFiles, TESTS_EXTENSIONS } from '../path-rules';
import { formatPath, GenerateError, IFailedFile, InputError } from './errors';
import { warnAboutSyntaxErrorsInSource } from './from-source';

const OUTPUT_PARAM = 'pathOutput';

export interface IPathOptions {
  /** The file or folder to write. A path that ends with a slash is a folder. */
  pathOutput?: string;
}

/** The result for an input file. */
export interface IGeneratedFile {
  pathInput: string;
  /** The generated code, or nothing when the input has nothing to generate. */
  content?: string;
  /** The file where the code is written, or nothing when it is only returned. */
  pathOutput?: string;
  /** Why there is nothing to generate, when there is no `content`. */
  reason?: string;
  warnings: string[];
}

interface IInputPath {
  /** The files to use when the path is a folder, i.e. `.test.ts`. */
  extensions: string[];
  /** The names of the files start from this folder, and the output has the same subfolders. */
  defaultFolder: string;
  /** Pass a folder to `execute` as it is, instead of calling it for each of its files. */
  acceptsFolder?: boolean;
  /** This path is created when it does not exist. */
  isCreatable?: boolean;
}

export interface IGenerator<Opt extends IPathOptions> {
  /**
   * Generates the code for one input file.
   * @param root the folder that the name of the main input starts from. See `path-rules.ts`.
   * @returns the code, and where to write it when `options.pathOutput` is empty.
   */
  execute: (
    options: Opt,
    root: string,
    warn: (message: string) => void
  ) => Promise<Pick<IGeneratedFile, 'content' | 'pathOutput' | 'reason'>>;
  /** The options to use when they are not specified. */
  getDefaultOptions: (specified: Partial<Opt>) => Partial<Opt>;
  inputs: Record<string, IInputPath>;
  output: {
    /** The file name for an input file, when `pathOutput` is a folder or there are several input files. */
    getFileName: (inputName: string, options: Opt, root: string) => string;
    /** The folder to write to when `pathOutput` is not specified. Without it, the result is only returned. */
    defaultFolder?: string;
  };
}

/** The first tests file of the `./tests` folder, for the functions that need one and have none specified. */
export function getFirstTestsFile(): string {
  const folder = getDefaultTestsFolder();
  if (!fs.existsSync(folder)) {
    throw new InputError(`Can't find ${folder}. Specify the tests with pathTestsInput.`);
  }
  const [file] = listFiles(folder, TESTS_EXTENSIONS);
  if (!file) {
    throw new InputError(`There is no ${formatExtensions(TESTS_EXTENSIONS)} file in ${folder}.`);
  }
  return file;
}

/** Warns about code that can't be read completely. The steps after a syntax error may be missing. */
export function warnAboutSyntaxErrors(pathTestsInput: string, warn: (message: string) => void): void {
  const source = fs.readFileSync(pathTestsInput).toString();
  warnAboutSyntaxErrorsInSource(source, { fileName: pathTestsInput, name: formatPath(pathTestsInput) }, warn);
}

export function isFolder(fullPath: string): boolean {
  return fs.statSync(fullPath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

export function assertExists(name: string, fullPath: string): void {
  if (!fs.existsSync(fullPath)) {
    throw new InputError(`Can't find ${fullPath}. Specify another path with ${name}.`);
  }
}

function formatExtensions(extensions: string[]): string {
  return extensions.map((extension) => `*${extension}`).join(' or ');
}

interface IExecutable<Opt> {
  options: Opt;
  inputFile: string;
  root: string;
}

/** Checks the paths, and replaces a folder by its files. */
function expandOptions<Opt extends IPathOptions>(
  { inputs, output }: Pick<IGenerator<Opt>, 'inputs' | 'output'>,
  options: Opt,
  isOutputFolder: boolean
): IExecutable<Opt>[] {
  let mainInput: { name: string; file: string } | undefined;
  let folderInput: { name: string; folder: string; files: string[] } | undefined;

  for (const name of Object.keys(inputs)) {
    const { extensions, acceptsFolder, isCreatable } = inputs[name];
    const value: unknown = options[name as keyof Opt];
    if (typeof value !== 'string' || (isCreatable && !fs.existsSync(value))) {
      continue;
    }
    assertExists(name, value);
    if (isFolder(value) && !acceptsFolder) {
      const files = listFiles(value, extensions);
      if (files.length === 0) {
        throw new InputError(`There is no ${formatExtensions(extensions)} file in ${value}.`);
      }
      folderInput = { name, folder: value, files };
    } else {
      mainInput = { name, file: value };
    }
  }

  const getOutput = (inputFile: string, inputOptions: Opt, root: string): string | undefined => {
    const { pathOutput } = options;
    if (!pathOutput || !(isOutputFolder || folderInput)) {
      return pathOutput;
    }
    const inputName = path.basename(inputFile).replace(/(\.test)?\.[^.]+$/, '');
    return path.join(
      isOutputFolder ? pathOutput : path.dirname(pathOutput),
      // Files of different folders can have the same name.
      path.relative(root, path.dirname(inputFile)),
      output.getFileName(inputName, inputOptions, root)
    );
  };

  const createExecutable = (name: string, inputFile: string, inputPath: string): IExecutable<Opt> => {
    const root = getRoot(inputPath, inputs[name].defaultFolder);
    const inputOptions = { ...options, [name]: inputFile };
    return {
      options: { ...inputOptions, [OUTPUT_PARAM]: getOutput(inputFile, inputOptions, root) },
      inputFile,
      root
    };
  };

  if (folderInput) {
    const { name, folder, files } = folderInput;
    return files.map((file) => createExecutable(name, file, folder));
  }
  return mainInput ? [createExecutable(mainInput.name, mainInput.file, mainInput.file)] : [];
}

/** Leaves out the files that would replace the output of each other, such as math.test.ts and math.test.tsx. */
function removeConflicts<Opt extends IPathOptions>(
  executables: IExecutable<Opt>[]
): { executables: IExecutable<Opt>[]; failures: IFailedFile[] } {
  const groups = new Map<string, IExecutable<Opt>[]>();
  executables.forEach((executable) => {
    const key = executable.options.pathOutput;
    if (key) {
      groups.set(key, [...(groups.get(key) ?? []), executable]);
    }
  });
  const conflicts = [...groups].filter(([, group]) => group.length > 1);
  return {
    executables: executables.filter(
      (executable) => !conflicts.some(([, group]) => group.includes(executable))
    ),
    failures: conflicts.map(([pathOutput, group]) => {
      const names = group.map(({ inputFile }) => formatPath(inputFile)).join(' and ');
      const error = new InputError(`${names} have the same output ${pathOutput}, so it is not written.`);
      return { error, warnings: [] };
    })
  };
}

/**
 * Generates the code for a file, or for each file of a folder, and writes it.
 * @throws {InputError} when an option is not valid.
 * @throws {GenerateError} when some files can't be generated. It has the results of the other ones.
 */
export async function generateFiles<Opt extends IPathOptions>(
  generator: IGenerator<Opt>,
  givenOptions: Partial<Opt>
): Promise<IGeneratedFile[]> {
  const specified = Object.fromEntries(
    [...Object.keys(generator.inputs), OUTPUT_PARAM].flatMap((name) => {
      const value: unknown = givenOptions[name as keyof Opt];
      return typeof value === 'string' && value !== '' ? [[name, path.resolve(value)]] : [];
    })
  ) as Partial<Opt>;
  const options = { ...generator.getDefaultOptions(specified), ...specified } as Opt;
  const { defaultFolder } = generator.output;
  const pathOutput = options.pathOutput ?? (defaultFolder && path.resolve(defaultFolder));
  const isOutputFolder =
    !!pathOutput &&
    (!options.pathOutput || isFolder(pathOutput) || /[\\/]$/.test(givenOptions.pathOutput ?? ''));
  const { executables, failures } = removeConflicts(
    expandOptions(generator, { ...options, pathOutput }, isOutputFolder)
  );

  const files: IGeneratedFile[] = [];
  for (const { options: fileOptions, inputFile, root } of executables) {
    const warnings: string[] = [];
    try {
      const result = await generator.execute(fileOptions, root, (message) => warnings.push(message));
      const file: IGeneratedFile = { pathInput: inputFile, content: result.content, warnings };
      if (result.reason) {
        file.reason = result.reason;
      }
      const target = fileOptions.pathOutput ?? result.pathOutput;
      if (target && result.content !== undefined) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, result.content);
        file.pathOutput = target;
      }
      files.push(file);
    } catch (thrown) {
      const error = thrown instanceof Error ? thrown : new Error(String(thrown));
      failures.push({ pathInput: inputFile, error, warnings });
    }
  }
  if (failures.length > 0) {
    throw new GenerateError(failures, files);
  }
  return files;
}
