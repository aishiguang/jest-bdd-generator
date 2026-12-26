import * as path from 'path';
import type { IGeneratedFile } from './generate-files';

/** An error that the caller can solve, such as a path that does not exist. */
export class InputError extends Error {
  name = 'InputError';
}

export interface IFailedFile {
  /** The input file, or nothing when the error is about several of them. */
  pathInput?: string;
  error: Error;
  warnings: string[];
}

/** Some files could not be generated. The other ones are generated anyway. */
export class GenerateError extends Error {
  name = 'GenerateError';

  /**
   * @param failures the files that could not be generated.
   * @param files the results of the other files.
   */
  constructor(
    public readonly failures: IFailedFile[],
    public readonly files: IGeneratedFile[]
  ) {
    super(failures.map(formatFailure).join('\n'));
  }
}

export function formatFailure({ pathInput, error }: IFailedFile): string {
  // Only an error in this tool itself needs a stack.
  const isInternal = error instanceof TypeError || error instanceof ReferenceError;
  return `${pathInput ? `${formatPath(pathInput)}: ` : ''}${(isInternal && error.stack) || error.message}`;
}

/** Messages have paths from the working directory. */
export function formatPath(fullPath: string): string {
  return path.relative(process.cwd(), fullPath);
}
