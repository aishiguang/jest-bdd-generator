import { genDoc } from '../index';
import { printFiles, run } from './adapter';

void run({
  execute: genDoc,
  options: {
    pathTestsInput: 'Tests file, or a folder of them and its subfolders. Default: the first file in ./tests',
    pathOutput: 'Feature file or folder to write. Default: ./docs/features'
  },
  print: printFiles
});
