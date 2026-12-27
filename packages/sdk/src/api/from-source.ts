import { TestGeneratorFromSource } from '../gherkin-to-test/TestGeneratorFromSource';
import { JestToGherkin } from '../jest-to-gherkin/JestToGherkin';
import { getSyntaxErrors } from '../transpiler';
import { InputError } from './input-error';

/**
 * What the functions of the API and the web UI have in common: they work on source code. This file also runs in a
 * browser, so it can't import modules of Node.js.
 */

type Warn = (message: string) => void;
/** Formats code, such as `prettier.format`. */
export type Format = (
  code: string,
  options: { parser: 'typescript'; filepath: string }
) => Promise<string> | string;

/** Warns about code that can't be read completely. The steps after a syntax error may be missing. */
export function warnAboutSyntaxErrorsInSource(
  source: string,
  { fileName, name }: { fileName: string; name: string },
  warn: Warn
): void {
  const [error] = getSyntaxErrors(source, fileName);
  if (error) {
    warn(`${name}:${error}`);
  }
}

/**
 * The name of a tests file for code without a file. JSX needs the extension `.test.tsx`, and some code, such as
 * `<T>(value: T) => value`, is only valid without it.
 */
export function getTestsFileName(source: string): string {
  const [name, nameWithJsx] = ['tests.test.ts', 'tests.test.tsx'];
  const errors = getSyntaxErrors(source, name).length;
  return errors > 0 && getSyntaxErrors(source, nameWithJsx).length < errors ? nameWithJsx : name;
}

/** Formats the generated tests. */
export async function formatTests(
  code: string,
  { fileName, hasSyntaxErrors, format }: { fileName: string; hasSyntaxErrors: boolean; format: Format }
): Promise<string> {
  try {
    return await format(code, { parser: 'typescript', filepath: fileName });
  } catch (error) {
    // Code with syntax errors can't be formatted. The command warns about them, and nothing gets lost.
    if (hasSyntaxErrors) {
      return code;
    }
    throw error;
  }
}

/**
 * Checks the generated tests, and warns about what makes them fail.
 * @param content the generated tests. They are empty when other tests files have all the scenarios.
 * @returns why there is nothing to generate, or nothing when the tests are complete.
 */
export function checkTests(
  content: string | void,
  {
    generator,
    gherkinSource,
    name
  }: { generator: TestGeneratorFromSource; gherkinSource: string; name: string },
  warn: Warn
): string | undefined {
  generator.unknownIdentifiers.forEach((identifier) =>
    warn(
      `the tests do not have the identifier ${identifier} from the Examples. ` +
        `Define or import it, or write "${identifier}" in the feature file if it is text.`
    )
  );
  if (content === '') {
    return `every scenario of ${name} has a test.`;
  }
  if (!content) {
    throw new InputError('There is no Feature in this file.');
  }
  // Jest fails on a tests file without tests.
  return generator.hasScenarios(gherkinSource) ? undefined : `${name} has no scenarios.`;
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
 * Checks a generated feature file.
 * @returns why Gherkin can't read it, or nothing when it can.
 */
export function checkFeature(content: string): string | undefined {
  if (!/^\s*(Scenario|Given|When|Then)/m.test(content)) {
    // Otherwise an existing feature file is replaced by one without scenarios.
    throw new InputError('There are no tests inside a describe() in this file, so no feature is written.');
  }
  const gherkinError = getGherkinError(content);
  if (!gherkinError) {
    return undefined;
  }
  const features = content.match(/^Feature: /gm)?.length ?? 0;
  return features > 1
    ? `This file has ${features} describe() blocks, and each one becomes a Feature, but a feature file can only have one Feature. Move each describe() to its own tests file`
    : `Gherkin can't read the generated feature file. ${gherkinError}`;
}

/** The result for code that is not in a file. */
export interface IGeneratedSource {
  /** The generated code, or nothing when the input has nothing to generate. */
  content?: string;
  /** Why there is nothing to generate, when there is no `content`. */
  reason?: string;
  warnings: string[];
}

/** The names in the messages, where the ones of the commands have a path. */
export const TESTS_NAME = 'The tests';
export const FEATURE_NAME = 'The feature';

/** Does the same as `genTest`, for the source code of a feature and its tests. It only formats them with `format`. */
export async function genTestFromSource(
  { gherkinSource, testsSource }: { gherkinSource: string; testsSource: string },
  format?: Format
): Promise<IGeneratedSource> {
  const warnings: string[] = [];
  const warn: Warn = (message) => warnings.push(message);
  const fileName = getTestsFileName(testsSource);
  warnAboutSyntaxErrorsInSource(testsSource, { fileName, name: TESTS_NAME }, warn);
  const hasSyntaxErrors = warnings.length > 0;
  const generator = new TestGeneratorFromSource();
  const steps = generator.compileKnownStepsFromSource(testsSource, fileName);
  const code = generator.generateJestFromGherkin(steps, gherkinSource);
  const reason = checkTests(code, { generator, gherkinSource, name: FEATURE_NAME }, warn);
  if (reason || !code) {
    return { reason, warnings };
  }
  return {
    content: format ? await formatTests(code, { fileName, hasSyntaxErrors, format }) : code,
    warnings
  };
}

function transpile(testsSource: string): { transpiler: JestToGherkin; warnings: string[] } {
  const warnings: string[] = [];
  const fileName = getTestsFileName(testsSource);
  warnAboutSyntaxErrorsInSource(testsSource, { fileName, name: TESTS_NAME }, (message) =>
    warnings.push(message)
  );
  const transpiler = new JestToGherkin();
  transpiler.fileName = fileName;
  transpiler.transpile(testsSource, { fileName });
  return { transpiler, warnings };
}

/** Does the same as `genDoc`, for the source code of the tests. */
export function genDocFromSource(testsSource: string): IGeneratedSource {
  const { transpiler, warnings } = transpile(testsSource);
  const content = transpiler.outputCode();
  const problem = checkFeature(content);
  return { content, warnings: problem ? [...warnings, `${TESTS_NAME}: ${problem}`] : warnings };
}

/** Does the same as `genComments`, for the source code of the tests. */
export function genCommentsFromSource(testsSource: string): IGeneratedSource {
  const { transpiler, warnings } = transpile(testsSource);
  return { content: transpiler.generateComments(), warnings };
}

/** The code of each step of the tests, without the repeated ones. */
export function getStepsFromSource(testsSource: string): IGeneratedSource {
  const { transpiler, warnings } = transpile(testsSource);
  const { output } = transpiler;
  const content = output
    .filter((step, i) => output.findIndex(({ key, value }) => key === step.key && value === step.value) === i)
    .flatMap((step) => step.sourceCode?.statements?.map((statement) => statement.getFullText()) ?? [])
    .join('');
  return content ? { content, warnings } : { reason: `${TESTS_NAME} have no steps with code.`, warnings };
}
