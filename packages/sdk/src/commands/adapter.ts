import * as path from 'path';
import * as fs from 'fs';
import * as ts from 'typescript';
import { getDefaultTestsFolder, getRoot, listFiles, TESTS_EXTENSIONS } from '../path-rules';

const OUTPUT_PARAM = 'pathOutput';

type IPathOptions = Record<string, unknown> & { [OUTPUT_PARAM]?: string };

export interface IInputPath {
  /** Shown by `--help`. */
  description: string;
  /** The files to use when the path is a folder, i.e. `.test.ts`. */
  extensions: string[];
  /** The names of the files start from this folder, and the output has the same subfolders. */
  defaultFolder: string;
  /** Pass a folder to the command as it is, instead of calling the command for each of its files. */
  acceptsFolder?: boolean;
  /** The command creates this path when it does not exist. */
  isCreatable?: boolean;
}

export interface ICommand<Opt extends IPathOptions, Ret> {
  /** @param root the folder that the name of the main input starts from. See `path-rules.ts`. */
  execute: (options: Opt, root: string) => Ret | Promise<Ret>;
  /** The options to use when they are not specified. */
  getDefaultOptions: (specified: Partial<Opt>) => Partial<Opt>;
  inputs: Record<string, IInputPath>;
  output: {
    description: string;
    /** The file name for an input file, when `pathOutput` is a folder or there are several input files. */
    getFileName?: (inputName: string, options: Opt, root: string) => string;
    /** The folder to write to when `pathOutput` is not specified. Without it, the result is printed. */
    defaultFolder?: string;
  };
  /** Shown at the end of `--help`. */
  note?: string;
}

/** An error that the user can solve. It is shown without a stack. */
export class CommandError extends Error {}

function getCommandName(): string {
  return path.basename(process.argv[1], '.js');
}

function formatExtensions(extensions: string[]): string {
  return extensions.map((extension) => `*${extension}`).join(' or ');
}

function printUsage(command: Pick<ICommand<never, unknown>, 'inputs' | 'output' | 'note'>): void {
  const descriptions: Array<[string, string]> = [
    ...Object.keys(command.inputs).map((name): [string, string] => [name, command.inputs[name].description]),
    [OUTPUT_PARAM, command.output.description]
  ];
  console.log(
    [
      `Usage: ${getCommandName()} [option=value ...]`,
      '',
      'Options:',
      ...descriptions.map(([name, description]) => `  ${`${name}=`.padEnd(18)}${description}`),
      ...(command.note ? ['', command.note] : [])
    ].join('\n')
  );
}

/** The first tests file of the `./tests` folder, for the commands that need one and have none specified. */
export function getFirstTestsFile(): string {
  const folder = getDefaultTestsFolder();
  if (!fs.existsSync(folder)) {
    throw new CommandError(`Can't find ${folder}. Specify the tests with pathTestsInput=<path>.`);
  }
  const [file] = listFiles(folder, TESTS_EXTENSIONS);
  if (!file) {
    throw new CommandError(`There is no ${formatExtensions(TESTS_EXTENSIONS)} file in ${folder}.`);
  }
  return file;
}

/** Warns about code that can't be read completely. The steps after a syntax error may be missing. */
export function warnAboutSyntaxErrors(pathTestsInput: string): void {
  const source = fs.readFileSync(pathTestsInput).toString();
  const { diagnostics } = ts.transpileModule(source, { fileName: pathTestsInput, reportDiagnostics: true });
  const [error] = diagnostics ?? [];
  if (error?.file && error.start !== undefined) {
    const { line, character } = error.file.getLineAndCharacterOfPosition(error.start);
    const position = `${path.relative(process.cwd(), pathTestsInput)}:${line + 1}:${character + 1}`;
    console.warn(`Warning: ${position}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`);
  }
}

function isFolder(fullPath: string): boolean {
  return fs.statSync(fullPath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

/** Reads `name=value` arguments. The names are not case sensitive. */
function readArguments(names: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  process.argv.slice(2).forEach((arg) => {
    const [, name, value] = arg.match(/^([^=]+)=(.*)$/s) ?? [];
    const known = names.find((n) => n.toLowerCase() === name?.toLowerCase());
    if (known) {
      if (value) {
        values[known] = value;
      }
    } else if (name || arg.startsWith('-')) {
      console.warn(`Unknown option: ${name ?? arg}. The options are ${names.join(', ')}.`);
    }
  });
  return values;
}

function printError(error: unknown, inputFile?: string): void {
  const prefix = inputFile ? `${path.relative(process.cwd(), inputFile)}: ` : '';
  // Only an error in this tool itself needs a stack.
  const isInternal = error instanceof TypeError || error instanceof ReferenceError;
  const message = error instanceof Error ? (isInternal ? error.stack : error.message) : String(error);
  console.error(`Error: ${prefix}${message}`);
  process.exitCode = 1;
}

interface IExecutable<Opt> {
  options: Opt;
  inputFile?: string;
  root: string;
}

/** Checks the paths, and replaces a folder by its files for the commands that work on one file. */
function expandOptions<Opt extends IPathOptions>(
  { inputs, output }: Pick<ICommand<Opt, unknown>, 'inputs' | 'output'>,
  options: Opt,
  isOutputFolder: boolean
): IExecutable<Opt>[] {
  let mainInput: { name: string; file: string } | undefined;
  let folderInput: { name: string; folder: string; files: string[] } | undefined;

  for (const name of Object.keys(inputs)) {
    const { extensions, acceptsFolder, isCreatable } = inputs[name];
    const value = options[name];
    if (typeof value !== 'string') {
      continue;
    }
    if (!fs.existsSync(value)) {
      if (isCreatable) {
        continue;
      }
      throw new CommandError(`Can't find ${value}. Specify another path with ${name}=<path>.`);
    }
    if (isFolder(value) && !acceptsFolder) {
      const files = listFiles(value, extensions);
      if (files.length > 0) {
        folderInput = { name, folder: value, files };
      } else if (!isCreatable) {
        throw new CommandError(`There is no ${formatExtensions(extensions)} file in ${value}.`);
      }
    } else {
      mainInput = { name, file: value };
    }
  }

  const getOutput = (inputFile: string, inputOptions: Opt, root: string): string | undefined => {
    const pathOutput = options[OUTPUT_PARAM];
    if (!pathOutput || !output.getFileName || !(isOutputFolder || folderInput)) {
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
  return mainInput
    ? [createExecutable(mainInput.name, mainInput.file, mainInput.file)]
    : [{ options, root: process.cwd() }];
}

/** Leaves out the files that would replace the output of each other, such as math.test.ts and math.test.tsx. */
function removeConflicts<T extends IExecutable<IPathOptions>>(executables: T[]): T[] {
  const groups = new Map<string, T[]>();
  executables.forEach((executable) => {
    const key = executable.options[OUTPUT_PARAM];
    if (key && executables.length > 1) {
      groups.set(key, [...(groups.get(key) ?? []), executable]);
    }
  });
  const conflicts = [...groups].filter(([, group]) => group.length > 1);
  conflicts.forEach(([pathOutput, group]) => {
    const names = group.map(({ inputFile = '' }) => path.relative(process.cwd(), inputFile)).join(' and ');
    printError(new CommandError(`${names} have the same output ${pathOutput}, so it is not written.`));
  });
  return executables.filter((executable) => !conflicts.some(([, group]) => group.includes(executable)));
}

/**
 * Runs a command with the options of the command line. A folder runs the command for each of its files, and a file
 * that fails doesn't stop the other ones. Errors are printed, and set the exit code of the process.
 */
export async function run<Opt extends IPathOptions, Ret>(command: ICommand<Opt, Ret>): Promise<Ret[]> {
  if (process.argv.slice(2).some((arg) => arg === '--help' || arg === '-h')) {
    printUsage(command);
    return [];
  }

  let executables: IExecutable<Opt>[];
  try {
    const args = readArguments([...Object.keys(command.inputs), OUTPUT_PARAM]);
    const paths = Object.fromEntries(
      Object.entries(args).map(([name, value]) => [name, path.resolve(process.cwd(), value)])
    );
    const options = { ...command.getDefaultOptions(paths as Partial<Opt>), ...paths } as Opt;
    const { defaultFolder } = command.output;
    const pathOutput = options[OUTPUT_PARAM] ?? (defaultFolder && path.resolve(process.cwd(), defaultFolder));
    const isOutputFolder =
      !!pathOutput &&
      (!options[OUTPUT_PARAM] || isFolder(pathOutput) || /[\\/]$/.test(args[OUTPUT_PARAM] ?? ''));
    executables = removeConflicts(
      expandOptions(command, { ...options, [OUTPUT_PARAM]: pathOutput }, isOutputFolder)
    );
  } catch (error) {
    printError(error);
    return [];
  }

  const results: Ret[] = [];
  for (const { options, inputFile, root } of executables) {
    try {
      const result = await command.execute(options, root);
      const pathOutput = options[OUTPUT_PARAM];
      // The result of `runTests` is a boolean, and it writes the report by itself.
      if (typeof pathOutput === 'string' && typeof result === 'string') {
        fs.mkdirSync(path.dirname(pathOutput), { recursive: true });
        fs.writeFileSync(pathOutput, result);
      } else if (result !== undefined) {
        console.log(result);
      }
      results.push(result);
    } catch (error) {
      printError(error, inputFile);
    }
  }
  return results;
}
