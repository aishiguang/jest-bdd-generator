import * as path from 'path';
import { generateComments } from '../jest-to-gherkin';
import { getFirstTestsFile, run, warnAboutSyntaxErrors } from './adapter';
import { getDefaultTestsFolder, TESTS_EXTENSIONS } from '../path-rules';

type IOptions = Parameters<typeof generateComments>[0] & { pathOutput?: string };

void run<IOptions, string>({
  execute: (options) => {
    warnAboutSyntaxErrors(options.pathTestsInput);
    return generateComments(options);
  },
  getDefaultOptions: ({ pathTestsInput }) => ({ pathTestsInput: pathTestsInput ?? getFirstTestsFile() }),
  inputs: {
    pathTestsInput: {
      description: 'Tests file, or a folder of them and its subfolders. Default: the first file in ./tests',
      extensions: TESTS_EXTENSIONS,
      defaultFolder: getDefaultTestsFolder()
    }
  },
  output: {
    description: 'Tests file or folder to write. Default: print the result',
    getFileName: (_name, { pathTestsInput }) => path.basename(pathTestsInput)
  }
});
