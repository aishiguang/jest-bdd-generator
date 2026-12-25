import { TestGenerator } from '../gherkin-to-test';

import { CommandError, listFiles, run, warnAboutSyntaxErrors } from './adapter';
import { CELL_RULE } from '../example-cells';
import * as path from 'path';
import * as fs from 'fs';

type IOptions = Parameters<TestGenerator['generateGherkin']>[0] & { pathOutput?: string };

function getDefaultOptions({ pathGherkinInput }: Partial<IOptions>): Partial<IOptions> {
  const defaultFeatures = path.join(process.cwd(), './docs/features');
  const pathTests = path.join(process.cwd(), './tests');
  const [firstTestsFile] = fs.existsSync(pathTests) ? listFiles(pathTests, '.test.ts') : [];
  if (pathGherkinInput || !firstTestsFile) {
    // `pathTestsInput` stays empty: the generator finds the tests file by the name of the Gherkin file.
    return { pathGherkinInput: defaultFeatures };
  }

  const name = path.basename(firstTestsFile, '.test.ts');
  return { pathTestsInput: firstTestsFile, pathGherkinInput: path.join(defaultFeatures, `${name}.feature`) };
}

/** The tests file to use: the specified one, or the default file name when a folder is specified. */
function getTestsPath(generator: TestGenerator, { pathTestsInput, pathGherkinInput }: IOptions): string {
  const defaultTestsPath = generator.getDefaultTestsPath(pathGherkinInput);
  if (!pathTestsInput) {
    return defaultTestsPath;
  }
  const isFolder = fs.existsSync(pathTestsInput)
    ? fs.statSync(pathTestsInput).isDirectory()
    : path.extname(pathTestsInput) === '';
  return isFolder ? path.join(pathTestsInput, path.basename(defaultTestsPath)) : pathTestsInput;
}

async function execute(options: IOptions): Promise<string> {
  const generator = new TestGenerator();
  const testsPath = getTestsPath(generator, options);
  if (fs.existsSync(testsPath)) {
    warnAboutSyntaxErrors(testsPath);
  }
  const testingCode = await generator.generateGherkin({ ...options, pathTestsInput: testsPath });

  generator.unknownIdentifiers.forEach((name) =>
    console.warn(
      `Warning: the tests do not have the identifier ${name} from the Examples. ` +
        `Define or import it, or write "${name}" in the feature file if it is text.`
    )
  );
  if (!testingCode) {
    throw new CommandError('There is no Feature in this file.');
  }
  if (!options.pathOutput && !fs.existsSync(testsPath)) {
    fs.mkdirSync(path.dirname(testsPath), { recursive: true });
    fs.writeFileSync(testsPath, testingCode);
    return `Generated ${testsPath}`;
  }
  return testingCode;
}

void run<IOptions, string>({
  execute,
  getDefaultOptions,
  inputs: {
    pathTestsInput: {
      description: 'Tests file or folder with the steps to reuse. Default: ./tests/<feature name>.test.ts',
      extension: '.test.ts',
      acceptsFolder: true,
      isCreatable: true
    },
    pathGherkinInput: {
      description: 'Feature file, or a folder of them. Default: the feature of the first file in ./tests',
      extension: '.feature'
    }
  },
  output: {
    description: 'Tests file or folder to write. Default: create the tests file, or print when it exists',
    getFileName: (name) => `${name}.test.ts`
  },
  note: CELL_RULE
});
