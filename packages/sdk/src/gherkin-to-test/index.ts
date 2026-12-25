/* eslint-disable @typescript-eslint/no-unused-vars */
import { AstBuilder, GherkinClassicTokenMatcher, Parser /*, compile */ } from '@cucumber/gherkin';
import { /* GherkinDocument, */ IdGenerator /* , PickleStep */ } from '@cucumber/messages';
import * as prettier from 'prettier';
import { JestToGherkin } from '../jest-to-gherkin';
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
    return this.compileKnownStepsFromSource(source);
  }

  /**
   * The tests file that belongs to a Gherkin file, unless another one is specified.
   * @param pathGherkinInput path to the Gherkin file, i.e. `./docs/features/format.feature`
   * @returns path to the tests file, i.e. `./tests/format.test.ts` in the current working directory.
   */
  getDefaultTestsPath(pathGherkinInput: string): string {
    const name = path.basename(pathGherkinInput, path.extname(pathGherkinInput));
    return path.join(process.cwd(), 'tests', `${name}.test.ts`);
  }

  /**
   * Generate Jest testing code from a Gherkin file, reusing the steps of a tests file.
   * @param options.pathTestsInput path to the tests file. If it is not specified, `getDefaultTestsPath` is used,
   * and if that file does not exist, the tests are generated with a blank template.
   * @param options.pathGherkinInput path to the Gherkin file.
   * @returns Jest testing code in TypeScript, or undefined if cannot find the Feature definition.
   */
  async generateGherkin(options: {
    pathTestsInput?: string;
    pathGherkinInput: string;
  }): Promise<string | void> {
    const { pathGherkinInput } = options;
    const pathTestsInput = options.pathTestsInput ?? this.getDefaultTestsPath(pathGherkinInput);
    const isBlank = !options.pathTestsInput && !fs.existsSync(pathTestsInput);
    const steps = isBlank ? this.compileKnownStepsFromSource('') : this.compileKnownSteps(pathTestsInput);
    const gherkinSource = fs.readFileSync(pathGherkinInput).toString();
    const testingCode = this.generateGherkinFromSource(steps, gherkinSource);
    return testingCode ? prettier.format(testingCode, { parser: 'typescript' }) : undefined;
  }
}
