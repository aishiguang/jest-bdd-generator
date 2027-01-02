import * as fs from 'fs';
import { compose } from '../jest-to-gherkin';
import { getDefaultTestsFolder, TESTS_EXTENSIONS } from '../path-rules';
import { formatPath, InputError } from './errors';
import { checkFeature } from './from-source';
import { generateFiles, getFirstTestsFile, IGeneratedFile, warnAboutSyntaxErrors } from './generate-files';

export interface IGenDocOptions {
  /** Tests file, or a folder of them and its subfolders. Default: the first file in `./tests`. */
  pathTestsInput?: string;
  /** Feature file or folder to write. Default: `./docs/features`. */
  pathOutput?: string;
}

/**
 * Generates and writes a Gherkin feature file from the tests. The `jbgen doc` command calls this function.
 * @returns the result for each tests file.
 */
export async function genDoc(options: IGenDocOptions = {}): Promise<IGeneratedFile[]> {
  return generateFiles<IGenDocOptions & { pathTestsInput: string }>(
    {
      execute: async ({ pathTestsInput, pathOutput }, _root, warn) => {
        warnAboutSyntaxErrors(pathTestsInput, warn);
        const content = compose({ pathTestsInput });
        const reason = checkFeature(content);
        if (reason) {
          if (pathOutput && fs.existsSync(pathOutput)) {
            throw new InputError(`${reason}. ${formatPath(pathOutput)} is not replaced.`);
          }
          warn(`${formatPath(pathTestsInput)}: ${reason}`);
        }
        return { content };
      },
      getDefaultOptions: ({ pathTestsInput }) => ({ pathTestsInput: pathTestsInput ?? getFirstTestsFile() }),
      inputs: {
        pathTestsInput: { extensions: TESTS_EXTENSIONS, defaultFolder: getDefaultTestsFolder() }
      },
      output: { defaultFolder: './docs/features', getFileName: (name) => `${name}.feature` }
    },
    options
  );
}
