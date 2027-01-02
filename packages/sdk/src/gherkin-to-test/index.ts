/* eslint-disable @typescript-eslint/no-unused-vars */
import { AstBuilder, GherkinClassicTokenMatcher, Parser /*, compile */ } from '@cucumber/gherkin';
import { /* GherkinDocument, */ IdGenerator /* , PickleStep */ } from '@cucumber/messages';
import * as prettier from 'prettier';
import { formatTests } from '../api/from-source';
import { JestToGherkin } from '../jest-to-gherkin';
import { getTestsPath } from '../path-rules';
import { Step } from '../types';
import * as fs from 'fs';
import * as path from 'path';
import { IMissingStep, TestGeneratorFromSource } from './TestGeneratorFromSource';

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
   * Steps of the Gherkin file that the tests in `pathOtherTests` don't have. These files are not generated again, so
   * the steps are not in the result of `generateGherkin`.
   */
  missingSteps: (IMissingStep & { pathTests: string })[] = [];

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
    const otherFiles = pathOtherTests.map((file) => ({ file, steps: this.compileKnownSteps(file) }));
    const stepsOfOtherFiles = otherFiles.flatMap((other) => other.steps);
    const isBlank = !fs.existsSync(pathTestsInput);
    const steps = isBlank
      ? this.compileKnownStepsFromSource('', path.basename(pathTestsInput))
      : this.compileKnownSteps(pathTestsInput);
    const gherkinSource = fs.readFileSync(pathGherkinInput).toString();
    const isTest = (title: string) => (step: Step) => step.key === 'Scenario' && step.value === title;
    this.missingSteps = this.findMissingSteps(stepsOfOtherFiles, gherkinSource)
      .filter(({ title }) => !steps.some(isTest(title)))
      .flatMap((missing) => {
        const other = otherFiles.find((item) => item.steps.some(isTest(missing.title)));
        return other ? [{ ...missing, pathTests: other.file }] : [];
      });
    // New tests point to their scenario with the path from the folder of the command, i.e. `docs/features/math.feature`.
    this.featurePath = path.relative(process.cwd(), path.resolve(pathGherkinInput)).split(path.sep).join('/');
    const testingCode = this.generateJestFromGherkin(steps, gherkinSource, stepsOfOtherFiles);
    if (!testingCode) {
      return testingCode;
    }
    return formatTests(testingCode, {
      fileName: pathTestsInput,
      hasSyntaxErrors: !!this.transpiler?.syntaxErrors.length,
      format: prettier.format
    });
  }
}
