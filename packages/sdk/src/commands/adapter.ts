import * as path from 'path';
import type { IGeneratedFile } from '../index';
import { formatFailure, GenerateError } from '../api/errors';

/**
 * The commands only read the options of the command line, call the SDK, and print the result. Everything else belongs to
 * `src/api`, so that it also works without the command line.
 */
export interface ICommand<Opt, Ret> {
  execute: (options: Opt) => Promise<Ret>;
  /** The names and descriptions of the options, for `--help`. */
  options: Record<keyof Opt & string, string>;
  print: (result: Ret, options: Opt) => void;
  /** Shown at the end of `--help`. */
  note?: string;
}

/** The names from before `jbgen`, i.e. `gen-report`. They have no subcommands. */
const OLD_NAME = /^gen-(\w+)$/;

function getBinName(): string {
  return path.basename(process.argv[1], '.js');
}

/** The command as it was typed, i.e. `jbgen report` or `gen-report`. */
function getCommandName(): string {
  const name = getBinName();
  return OLD_NAME.test(name) ? name : `${name} ${process.argv[2]}`;
}

/** Goes to the standard error, so that scripts that read the output of the command keep working. */
function warnAboutOldName(): void {
  const [oldName, subcommand] = getBinName().match(OLD_NAME) ?? [];
  if (oldName) {
    console.warn(
      `Warning: ${oldName} will be removed in a later version. Run jbgen ${subcommand} instead, with the same options.`
    );
  }
}

function printUsage({
  options,
  note
}: Pick<ICommand<Record<string, string>, never>, 'options' | 'note'>): void {
  console.log(
    [
      `Usage: ${getCommandName()} [option=value ...]`,
      '',
      'Options:',
      ...Object.entries(options).map(([name, description]) => `  ${`${name}=`.padEnd(18)}${description}`),
      ...(note ? ['', note] : [])
    ].join('\n')
  );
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

function printWarnings(warnings: string[]): void {
  warnings.forEach((warning) => console.warn(`Warning: ${warning}`));
}

/** Prints the warnings, and the code that is not written to a file. */
export function printFiles(files: IGeneratedFile[]): void {
  files.forEach(({ content, pathOutput, warnings }) => {
    printWarnings(warnings);
    if (content !== undefined && !pathOutput) {
      console.log(content);
    }
  });
}

/** Calls the SDK with the options of the command line. Errors are printed, and set the exit code of the process. */
export async function run<Opt extends { [name in keyof Opt]?: string }, Ret>(
  command: ICommand<Opt, Ret>
): Promise<void> {
  warnAboutOldName();
  if (process.argv.slice(2).some((arg) => arg === '--help' || arg === '-h')) {
    printUsage(command);
    return;
  }
  const options = readArguments(Object.keys(command.options)) as Opt;
  try {
    command.print(await command.execute(options), options);
  } catch (thrown) {
    process.exitCode = 1;
    if (thrown instanceof GenerateError) {
      command.print(thrown.files as Ret, options);
      thrown.failures.forEach((failure) => {
        printWarnings(failure.warnings);
        console.error(`Error: ${formatFailure(failure)}`);
      });
    } else {
      const error = thrown instanceof Error ? thrown : new Error(String(thrown));
      console.error(`Error: ${formatFailure({ error, warnings: [] })}`);
    }
  }
}
