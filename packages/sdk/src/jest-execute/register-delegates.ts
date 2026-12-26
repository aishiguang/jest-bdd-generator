import * as fs from 'fs';
import { JestToGherkin } from '../jest-to-gherkin';
import { DelegateJest, registerDelegates } from './delegate-jest';
import { getRealPath, getTestsFiles } from './matched-tests';

// Cucumber loads this file. The tests files are only read, because Jest runs them: loading them here depends on the
// module system of the project.
[...new Set(getTestsFiles().map(getRealPath))].forEach((fileName) => {
  const transpiler = new JestToGherkin();
  transpiler.transpile(fs.readFileSync(fileName).toString(), { fileName });
  new DelegateJest(fileName).delegateTo(transpiler.steps);
});
registerDelegates();
