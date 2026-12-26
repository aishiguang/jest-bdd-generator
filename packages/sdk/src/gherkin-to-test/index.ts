/* eslint-disable @typescript-eslint/no-unused-vars */
import { AstBuilder, GherkinClassicTokenMatcher, Parser /*, compile */ } from '@cucumber/gherkin';
import { /* GherkinDocument, */ IdGenerator /* , PickleStep */ } from '@cucumber/messages';
import * as prettier from 'prettier';
import { JestToGherkin } from '../jest-to-gherkin';
import { getTestsPath } from '../path-rules';
// import { Step } from '../types';
import * as fs from 'fs';
import * as path from 'path';
import { TestGeneratorFromSource } from './TestGeneratorFromSource';

/*

var builder = new Gherkin.AstBuilder(uuidFn)
var matcher = new Gherkin.GherkinClassicTokenMatcher() // or Gherkin.GherkinInMarkdownTokenMatcher()

var parser = new Gherkin.Parser(builder, matcher)
var gherkinDocument = parser.parse('Feature: ...')
var pickles = Gherkin.compile(gherkinDocument, 'uri_of_the_feature.feature', uuidFn)

*/

const newId = IdGenerator.uuid();
const builder = new AstBuilder(newId);
const matcher = new GherkinClassicTokenMatcher();
const _parser = new Parser(builder, matcher);
// const pickles =
// console.log(pickles)

export class TestGenerator extends TestGeneratorFromSource {
  compileKnownSteps(pathTestInput: string): JestToGherkin['output'] {
    const source = fs.readFileSync(pathTestInput).toString();
    return this.compileKnownStepsFromSource(source, path.basename(pathTestInput));
  }

  /**
   * The tests file that belongs to a Gherkin file, unless another one is specified.
   * @param pathGherkinInput path to the Gherkin file, i.e. `./docs/features/format.feature`
   * @returns path to the tests file, i.e. `./tests/format.test.ts` in the current working directory. It has the same
   * folders as the Gherkin file has in `./docs/features`.
   */
  getDefaultTestsPath(pathGherkinInput: string): string {
    return getTestsPath(pathGherkinInput);
  }

  /**
   * Generate Jest testing code from a Gherkin file, reusing the steps of a tests file.
   * @param options.pathTestsInput path to the tests file. If it is not specified, `getDefaultTestsPath` is used.
   * If the file does not exist, the tests are generated with a blank template.
   * @param options.pathGherkinInput path to the Gherkin file.
   * @param options.pathOtherTests paths to other tests files of the same Feature. Their steps are reused, and their
   * scenarios are not generated again.
   * @returns Jest testing code in TypeScript, or undefined if cannot find the Feature definition. It is empty when the
   * other tests files have all the scenarios.
   */
  async generateGherkin(options: {
    pathTestsInput?: string;
    pathGherkinInput: string;
    pathOtherTests?: string[];
  }): Promise<string | void> {
    const { pathGherkinInput, pathOtherTests = [] } = options;
    const pathTestsInput = options.pathTestsInput ?? this.getDefaultTestsPath(pathGherkinInput);
    // `compileKnownSteps` keeps the last source code, which has to be the one of the tests file to generate.
    const stepsOfOtherFiles = pathOtherTests.flatMap((file) => this.compileKnownSteps(file));
    const isBlank = !fs.existsSync(pathTestsInput);
    const steps = isBlank ? this.compileKnownStepsFromSource('') : this.compileKnownSteps(pathTestsInput);
    const gherkinSource = fs.readFileSync(pathGherkinInput).toString();
    const testingCode = this.generateJestFromGherkin(steps, gherkinSource, stepsOfOtherFiles);
    if (!testingCode) {
      return testingCode;
    }
    try {
      return await prettier.format(testingCode, { parser: 'typescript', filepath: pathTestsInput });
    } catch (error) {
      // Code with syntax errors can't be formatted. The command warns about them, and nothing gets lost.
      if (this.transpiler?.syntaxErrors.length) {
        return testingCode;
      }
      throw error;
    }
  }
}
