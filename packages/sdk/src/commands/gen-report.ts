import { CELL_RULE } from '../example-cells';
import { runTests } from '../index';
import { CommandError, run } from './adapter';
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
    pathFeatureInput: path.join(process.cwd(), './docs/features'),
    pathTestsInput: path.join(process.cwd(), './tests'),
    pathOutput: path.join(process.cwd(), './docs/reports')
  }),
  inputs: {
    pathFeatureInput: {
      description: 'Feature file, or a folder of them. Default: ./docs/features',
      extension: '.feature',
      acceptsFolder: true
    },
    pathTestsInput: {
      description: 'Tests file, or a folder of them. Default: ./tests',
      extension: '.test.ts',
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
