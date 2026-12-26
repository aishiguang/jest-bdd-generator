import { formatPath } from '../api/errors';
import { CELL_RULE } from '../example-cells';
import { genTest, IGeneratedFile, IGenTestOptions } from '../index';
import { printFiles, run } from './adapter';

void run<IGenTestOptions, IGeneratedFile[]>({
  execute: genTest,
  options: {
    pathTestsInput: 'Tests file, or a folder with the tests files of the feature. Default: ./tests',
    pathGherkinInput:
      'Feature file, or a folder of them and its subfolders. Default: the feature of the first file in ./tests',
    pathOutput: 'Tests file or folder to write. Default: create the tests file, or print when it exists'
  },
  print: (files, options) => {
    files.forEach((file) => {
      printFiles([file]);
      if (file.content === undefined) {
        console.log(`Nothing to generate: every scenario of ${formatPath(file.pathInput)} has a test.`);
      } else if (file.pathOutput && !options.pathOutput) {
        console.log(`Generated ${file.pathOutput}`);
      }
    });
  },
  note: CELL_RULE
});
