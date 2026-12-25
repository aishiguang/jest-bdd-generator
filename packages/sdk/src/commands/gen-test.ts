import { TestGenerator } from '../gherkin-to-test';

import { run } from './adapter'; // console.log(process.argv)
import * as path from 'path';
import * as fs from 'fs';

type IOptions = Parameters<TestGenerator['generateGherkin']>[0] & { pathOutput?: string };

function getDefaultOptions(): IOptions {
  const isSpecified = (name: string): boolean =>
    process.argv.some((arg) => arg.toLowerCase().startsWith(`${name.toLowerCase()}=`));

  const pathTests = path.join(process.cwd(), './tests');
  const files = fs.existsSync(pathTests) ? fs.readdirSync(pathTests) : [];
  if (isSpecified('pathGherkinInput') || files.length === 0) {
    // `pathTestsInput` stays empty: the generator finds the tests file by the name of the Gherkin file.
    return { pathGherkinInput: path.join(process.cwd(), './docs/features') };
  }

  const defaultFileEntry = files[0].match(/(\w+)\.test\.ts/)?.[1] ?? 'index';
  return {
    pathTestsInput: path.join(pathTests, `${defaultFileEntry}.test.ts`),
    pathGherkinInput: path.join(process.cwd(), `./docs/features/${defaultFileEntry}.feature`)
  };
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

async function execute(options: IOptions): Promise<string | void> {
  const generator = new TestGenerator();
  const testsPath = getTestsPath(generator, options);
  const testingCode = await generator.generateGherkin({ ...options, pathTestsInput: testsPath });

  if (testingCode && !options.pathOutput && !fs.existsSync(testsPath)) {
    fs.mkdirSync(path.dirname(testsPath), { recursive: true });
    fs.writeFileSync(testsPath, testingCode);
    return `Generated ${testsPath}`;
  }
  return testingCode;
}

void run(execute, getDefaultOptions(), ['pathTestsInput', 'pathGherkinInput'], ['pathTestsInput']);
