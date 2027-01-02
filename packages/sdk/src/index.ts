/**
 * The entry of the SDK for Node.js. Everything that the commands do is here, and the commands only read the options of
 * the command line, call one of these functions, and print the result.
 */
export { runTests, runTestsWithSummary } from './api/run-tests';
export type { IRunTestsOptions } from './api/run-tests';
export type { ICodeLocation, ICounts, IFailure, ITestsSummary } from './api/tests-summary';
export { genDoc } from './api/gen-doc';
export type { IGenDocOptions } from './api/gen-doc';
export { genTest } from './api/gen-test';
export type { IGenTestOptions } from './api/gen-test';
export { genComments } from './api/gen-comments';
export type { IGenCommentsOptions } from './api/gen-comments';
export { GenerateError, InputError } from './api/errors';
export type { IFailedFile } from './api/errors';
export type { IGeneratedFile } from './api/generate-files';

export { Transpile } from './transpiler';
export { compose, generateComments, JestToGherkin } from './jest-to-gherkin';
export { TestGenerator } from './gherkin-to-test';
export { TestGeneratorFromSource } from './gherkin-to-test/TestGeneratorFromSource';
export * from './types';
