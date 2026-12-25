import { compose } from '../jest-to-gherkin';
import { CommandError, getFirstTestsFile, run, warnAboutSyntaxErrors } from './adapter';
import { getDefaultTestsFolder, TESTS_EXTENSIONS } from '../path-rules';

type IOptions = Parameters<typeof compose>[0] & { pathOutput?: string };

function execute(options: IOptions): string {
  warnAboutSyntaxErrors(options.pathTestsInput);
  const gherkin = compose(options);
  if (!/^\s*(Scenario|Given|When|Then)/m.test(gherkin)) {
    // Otherwise an existing feature file is replaced by one without scenarios.
    throw new CommandError('There are no tests inside a describe() in this file, so no feature is written.');
  }
  return gherkin;
}

void run<IOptions, string>({
  execute,
  getDefaultOptions: ({ pathTestsInput }) => ({ pathTestsInput: pathTestsInput ?? getFirstTestsFile() }),
  inputs: {
    pathTestsInput: {
      description: 'Tests file, or a folder of them and its subfolders. Default: the first file in ./tests',
      extensions: TESTS_EXTENSIONS,
      defaultFolder: getDefaultTestsFolder()
    }
  },
  output: {
    description: 'Feature file or folder to write. Default: ./docs/features',
    defaultFolder: './docs/features',
    getFileName: (name) => `${name}.feature`
  }
});
