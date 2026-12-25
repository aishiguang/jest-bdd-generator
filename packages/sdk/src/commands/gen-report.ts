import { CELL_RULE } from '../example-cells';
import { runTests } from '../index';
import { CommandError, run } from './adapter';
import {
  FEATURE_EXTENSIONS,
  getDefaultFeaturesFolder,
  getDefaultTestsFolder,
  TESTS_EXTENSIONS
} from '../path-rules';
import * as path from 'path';
import * as fs from 'fs';

type IOptions = NonNullable<Parameters<typeof runTests>[0]>;

async function execute(options: IOptions): Promise<boolean> {
  const { pathOutput } = options;
  if (pathOutput && fs.existsSync(pathOutput) && !fs.statSync(pathOutput).isDirectory()) {
    throw new CommandError(`${pathOutput} is a file. pathOutput must be a folder.`);
  }
  return runTests(options);
}

void run({
  execute,
  getDefaultOptions: () => ({
    pathFeatureInput: getDefaultFeaturesFolder(),
    pathTestsInput: getDefaultTestsFolder(),
    pathOutput: path.join(process.cwd(), './docs/reports')
  }),
  inputs: {
    pathFeatureInput: {
      description: 'Feature file, or a folder of them and its subfolders. Default: ./docs/features',
      extensions: FEATURE_EXTENSIONS,
      defaultFolder: getDefaultFeaturesFolder(),
      acceptsFolder: true
    },
    pathTestsInput: {
      description: 'Tests file, or a folder of them and its subfolders. Default: ./tests',
      extensions: TESTS_EXTENSIONS,
      defaultFolder: getDefaultTestsFolder(),
      acceptsFolder: true
    }
  },
  output: { description: 'Folder of the report. Default: ./docs/reports' },
  note: CELL_RULE
}).then((results) => {
  // The report is written either way. The exit code tells CI whether all the scenarios passed.
  if (results.includes(false)) {
    process.exitCode = 1;
  }
});
