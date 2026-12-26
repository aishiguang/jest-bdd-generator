import * as fs from 'fs';
import { TestGeneratorFromSource } from '../gherkin-to-test/TestGeneratorFromSource';
import { compose } from '../jest-to-gherkin';
import { getDefaultTestsFolder, TESTS_EXTENSIONS } from '../path-rules';
import { formatPath, InputError } from './errors';
import { generateFiles, getFirstTestsFile, IGeneratedFile, warnAboutSyntaxErrors } from './generate-files';

export interface IGenDocOptions {
  /** Tests file, or a folder of them and its subfolders. Default: the first file in `./tests`. */
  pathTestsInput?: string;
  /** Feature file or folder to write. Default: `./docs/features`. */
  pathOutput?: string;
}

/** The first mistake that keeps Gherkin from reading a feature file, i.e. `(7:1): expected: ...`. */
function getGherkinError(content: string): string | undefined {
  try {
    new TestGeneratorFromSource().compileGherkinFromSource(content);
    return undefined;
  } catch (error) {
    const lines = (error instanceof Error ? error.message : String(error)).split('\n');
    return lines.find((line) => /^\(\d+:\d+\)/.test(line)) ?? lines[0];
  }
}

/**
 * Generates and writes a Gherkin feature file from the tests. The `jbgen doc` command calls this function.
 * @returns the result for each tests file.
 */
export async function genDoc(options: IGenDocOptions = {}): Promise<IGeneratedFile[]> {
  return generateFiles<IGenDocOptions & { pathTestsInput: string }>(
    {
      execute: async ({ pathTestsInput, pathOutput }, _root, warn) => {
        warnAboutSyntaxErrors(pathTestsInput, warn);
        const content = compose({ pathTestsInput });
        if (!/^\s*(Scenario|Given|When|Then)/m.test(content)) {
          // Otherwise an existing feature file is replaced by one without scenarios.
          throw new InputError(
            'There are no tests inside a describe() in this file, so no feature is written.'
          );
        }
        const gherkinError = getGherkinError(content);
        if (gherkinError) {
          const features = content.match(/^Feature: /gm)?.length ?? 0;
          const reason =
            features > 1
              ? `This file has ${features} describe() blocks, and each one becomes a Feature, but a feature file can only have one Feature. Move each describe() to its own tests file`
              : `Gherkin can't read the generated feature file. ${gherkinError}`;
          if (pathOutput && fs.existsSync(pathOutput)) {
            throw new InputError(`${reason}. ${formatPath(pathOutput)} is not replaced.`);
          }
          warn(`${formatPath(pathTestsInput)}: ${reason}`);
        }
        return { content };
      },
      getDefaultOptions: ({ pathTestsInput }) => ({ pathTestsInput: pathTestsInput ?? getFirstTestsFile() }),
      inputs: {
        pathTestsInput: { extensions: TESTS_EXTENSIONS, defaultFolder: getDefaultTestsFolder() }
      },
      output: { defaultFolder: './docs/features', getFileName: (name) => `${name}.feature` }
    },
    options
  );
}
