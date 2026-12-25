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

async function execute(options: IOptions): Promise<string | void> {
  const generator = new TestGenerator();
  const testingCode = await generator.generateGherkin(options);

  if (testingCode && !options.pathTestsInput && !options.pathOutput) {
    const defaultTestsPath = generator.getDefaultTestsPath(options.pathGherkinInput);
    if (!fs.existsSync(defaultTestsPath)) {
      fs.mkdirSync(path.dirname(defaultTestsPath), { recursive: true });
      fs.writeFileSync(defaultTestsPath, testingCode);
      return `Generated ${defaultTestsPath}`;
    }
  }
  return testingCode;
}

void run(execute, getDefaultOptions(), ['pathTestsInput', 'pathGherkinInput']);
