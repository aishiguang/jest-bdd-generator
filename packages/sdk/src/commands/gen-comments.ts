import { genComments } from '../index';
import { printFiles, run } from './adapter';

void run({
  execute: genComments,
  options: {
    pathTestsInput: 'Tests file, or a folder of them and its subfolders. Default: the first file in ./tests',
    pathOutput: 'Tests file or folder to write. Default: print the result'
  },
  print: printFiles
});
