import * as path from 'path';
import type { IGeneratedFile } from '../index';
import { formatFailure, GenerateError } from '../api/errors';

/**
 * The commands only read the options of the command line, call the SDK, and print the result. Everything else belongs to
 * `src/api`, so that it also works without the command line.
 */
export interface ICommand<Opt, Ret> {
  execute: (options: Opt, flags: Set<string>) => Promise<Ret>;
  /** The names and descriptions of the options, for `--help`. */
  options: Record<keyof Opt & string, string>;
  /** Options without a value, such as `--json`, and their descriptions for `--help`. */
  flags?: Record<string, string>;
  print: (result: Ret, options: Opt, flags: Set<string>) => void;
  /** Prints an error in the format of the output, such as JSON. The error is always in the standard error too. */
  printError?: (message: string, flags: Set<string>) => void;
  /** Shown at the end of `--help`. */
  note?: string;
}

/** The names from before `jbgen`, i.e. `gen-report`. They have no subcommands. */
const OLD_NAME = /^gen-(\w+)$/;

/** The subcommand of `jbgen` for each old name. `gen-test` writes a tests file, so its subcommand is `testfile`. */
const NEW_SUBCOMMANDS: Record<string, string> = { test: 'testfile' };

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
      `Warning: ${oldName} will be removed in a later version. Run jbgen ${NEW_SUBCOMMANDS[subcommand] ?? subcommand} instead, with the same options.`
    );
  }
}

function printUsage({
  options,
  flags = {},
  note
}: Pick<ICommand<Record<string, string>, never>, 'options' | 'flags' | 'note'>): void {
  const flagNames = Object.keys(flags);
  console.log(
    [
      `Usage: ${getCommandName()} [option=value ...]${flagNames.map((name) => ` [${name}]`).join('')}`,
      '',
      'Options:',
      ...Object.entries(options).map(([name, description]) => `  ${`${name}=`.padEnd(18)}${description}`),
      ...Object.entries(flags).map(([name, description]) => `  ${name.padEnd(18)}${description}`),
      ...(note ? ['', note] : [])
    ].join('\n')
  );
}

/** Reads `name=value` arguments. The names are not case sensitive. */
function readArguments(names: string[], flags: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  process.argv
    .slice(2)
    .filter((arg) => !flags.includes(arg))
    .forEach((arg) => {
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
  const flagNames = Object.keys(command.flags ?? {});
  const flags = new Set(process.argv.slice(2).filter((arg) => flagNames.includes(arg)));
  const options = readArguments(Object.keys(command.options), flagNames) as Opt;
  try {
    command.print(await command.execute(options, flags), options, flags);
  } catch (thrown) {
    process.exitCode = 1;
    if (thrown instanceof GenerateError) {
      command.print(thrown.files as Ret, options, flags);
      thrown.failures.forEach((failure) => {
        printWarnings(failure.warnings);
        console.error(`Error: ${formatFailure(failure)}`);
      });
    } else {
      const error = thrown instanceof Error ? thrown : new Error(String(thrown));
      const message = formatFailure({ error, warnings: [] });
      command.printError?.(message, flags);
      console.error(`Error: ${message}`);
    }
  }
}
