import { CELL_RULE } from '../example-cells';
import { IRunTestsOptions, ITestsSummary, runTests, runTestsWithSummary } from '../index';
import { run } from './adapter';

const JSON_FLAG = '--json';

void run<Omit<IRunTestsOptions, 'scenario'>, boolean | ITestsSummary>({
  execute: (options, flags) => (flags.has(JSON_FLAG) ? runTestsWithSummary(options) : runTests(options)),
  options: {
    pathFeatureInput: 'Feature file, or a folder of them and its subfolders. Default: ./docs/features',
    pathTestsInput: 'Tests file, or a folder of them and its subfolders. Default: ./tests',
    pathOutput: 'Folder of the report. Default: ./docs/reports'
  },
  flags: {
    [JSON_FLAG]:
      'Print one JSON object instead of the progress: the counts of scenarios and steps, and each failure with its feature file, line, step, expected and received values, and code.'
  },
  print: (result) => {
    const success = typeof result === 'boolean' ? result : result.success;
    console.log(typeof result === 'boolean' ? result : JSON.stringify(result, undefined, 2));
    // The report is written either way. The exit code tells CI whether all the scenarios passed.
    if (!success) {
      process.exitCode = 1;
    }
  },
  printError: (message, flags) => {
    if (flags.has(JSON_FLAG)) {
      console.log(JSON.stringify({ success: false, error: message }, undefined, 2));
    }
  },
  note: CELL_RULE
});
