import { CELL_RULE } from '../example-cells';
import { IRunTestsOptions, runTests } from '../index';
import { run } from './adapter';

void run<Omit<IRunTestsOptions, 'scenario'>, boolean>({
  execute: runTests,
  options: {
    pathFeatureInput: 'Feature file, or a folder of them and its subfolders. Default: ./docs/features',
    pathTestsInput: 'Tests file, or a folder of them and its subfolders. Default: ./tests',
    pathOutput: 'Folder of the report. Default: ./docs/reports'
  },
  print: (success) => {
    console.log(success);
    // The report is written either way. The exit code tells CI whether all the scenarios passed.
    if (!success) {
      process.exitCode = 1;
    }
  },
  note: CELL_RULE
});
