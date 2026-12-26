import * as path from 'path';
import { generateComments } from '../jest-to-gherkin';
import { getDefaultTestsFolder, TESTS_EXTENSIONS } from '../path-rules';
import { generateFiles, getFirstTestsFile, IGeneratedFile, warnAboutSyntaxErrors } from './generate-files';

export interface IGenCommentsOptions {
  /** Tests file, or a folder of them and its subfolders. Default: the first file in `./tests`. */
  pathTestsInput?: string;
  /** Tests file or folder to write. By default the code is only returned. */
  pathOutput?: string;
}

/**
 * Generates the step comments of the tests. The `jbgen comments` command calls this function.
 * @returns the result for each tests file.
 */
export async function genComments(options: IGenCommentsOptions = {}): Promise<IGeneratedFile[]> {
  return generateFiles<IGenCommentsOptions & { pathTestsInput: string }>(
    {
      execute: async ({ pathTestsInput }, _root, warn) => {
        warnAboutSyntaxErrors(pathTestsInput, warn);
        return { content: generateComments({ pathTestsInput }) };
      },
      getDefaultOptions: ({ pathTestsInput }) => ({ pathTestsInput: pathTestsInput ?? getFirstTestsFile() }),
      inputs: {
        pathTestsInput: { extensions: TESTS_EXTENSIONS, defaultFolder: getDefaultTestsFolder() }
      },
      output: { getFileName: (_name, { pathTestsInput }) => path.basename(pathTestsInput) }
    },
    options
  );
}
