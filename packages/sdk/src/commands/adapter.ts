import * as path from 'path';
import * as fs from 'fs';
import * as ts from 'typescript';

const OUTPUT_PARAM = 'pathOutput';

type IPathOptions = Record<string, unknown> & { [OUTPUT_PARAM]?: string };

export interface IInputPath {
  /** Shown by `--help`. */
  description: string;
  /** The files to use when the path is a folder, i.e. `.test.ts`. */
  extension: string;
  /** Pass a folder to the command as it is, instead of calling the command for each of its files. */
  acceptsFolder?: boolean;
  /** The command creates this path when it does not exist. */
  isCreatable?: boolean;
}

export interface ICommand<Opt extends IPathOptions, Ret> {
  execute: (options: Opt) => Ret | Promise<Ret>;
  /** The options to use when they are not specified. */
  getDefaultOptions: (specified: Partial<Opt>) => Partial<Opt>;
  inputs: Record<string, IInputPath>;
  output: {
    description: string;
    /** The file name for an input file, when `pathOutput` is a folder or there are several input files. */
    getFileName?: (inputName: string) => string;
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

function printUsage(command: Pick<ICommand<IPathOptions, unknown>, 'inputs' | 'output' | 'note'>): void {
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

/** The files of a folder with the given extension. Subfolders are not searched. */
export function listFiles(folder: string, extension: string): string[] {
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && !entry.name.startsWith('.') && entry.name.endsWith(extension))
    .map((entry) => path.join(folder, entry.name));
}

/** The first tests file of the `./tests` folder, for the commands that need one and have none specified. */
export function getFirstTestsFile(): string {
  const folder = path.join(process.cwd(), 'tests');
  if (!fs.existsSync(folder)) {
    throw new CommandError(`Can't find ${folder}. Specify the tests with pathTestsInput=<path>.`);
  }
  const [file] = listFiles(folder, '.test.ts');
  if (!file) {
    throw new CommandError(`There is no *.test.ts file in ${folder}.`);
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

/** Checks the paths, and replaces a folder by its files for the commands that work on one file. */
function expandOptions<Opt extends IPathOptions>(
  { inputs, output }: Pick<ICommand<Opt, unknown>, 'inputs' | 'output'>,
  options: Opt,
  isOutputFolder: boolean
): { options: Opt; inputFile?: string }[] {
  let mainInput: string | undefined;
  let folderInput: { name: string; files: string[] } | undefined;

  for (const name of Object.keys(inputs)) {
    const { extension, acceptsFolder, isCreatable } = inputs[name];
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
      const files = listFiles(value, extension);
      if (files.length > 0) {
        folderInput = { name, files };
      } else if (!isCreatable) {
        throw new CommandError(`There is no *${extension} file in ${value}.`);
      }
    } else {
      mainInput = value;
    }
  }

  const getOutput = (inputFile?: string): string | undefined => {
    const pathOutput = options[OUTPUT_PARAM];
    if (!pathOutput || !inputFile || !output.getFileName || !(isOutputFolder || folderInput)) {
      return pathOutput;
    }
    const inputName = path.basename(inputFile).replace(/(\.test)?\.[^.]+$/, '');
    return path.join(isOutputFolder ? pathOutput : path.dirname(pathOutput), output.getFileName(inputName));
  };

  const { name, files } = folderInput ?? {};
  if (!name || !files) {
    return [{ options: { ...options, [OUTPUT_PARAM]: getOutput(mainInput) }, inputFile: mainInput }];
  }
  return files.map((file) => ({
    options: { ...options, [name]: file, [OUTPUT_PARAM]: getOutput(file) },
    inputFile: file
  }));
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

  let executables: { options: Opt; inputFile?: string }[];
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
    executables = expandOptions(command, { ...options, [OUTPUT_PARAM]: pathOutput }, isOutputFolder);
  } catch (error) {
    printError(error);
    return [];
  }

  const results: Ret[] = [];
  for (const { options, inputFile } of executables) {
    try {
      const result = await command.execute(options);
      const pathOutput = options[OUTPUT_PARAM];
      // The result of `runTests` is a boolean, and it writes the report by itself.
      if (typeof pathOutput === 'string' && typeof result === 'string') {
        fs.mkdirSync(path.dirname(pathOutput), { recursive: true });
        fs.writeFileSync(pathOutput, result);
      } else {
        console.log(result);
      }
      results.push(result);
    } catch (error) {
      printError(error, inputFile);
    }
  }
  return results;
}
