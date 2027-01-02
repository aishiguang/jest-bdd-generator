/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/consistent-type-assertions */
/* eslint-disable @ttfe/@typescript-eslint/no-unnecessary-condition */
import type { AggregatedResult, AssertionResult } from '@jest/test-result';
import { removeFeatureLink } from '../feature-link';
import * as cucumber from '@cucumber/cucumber';
import type { runCLI } from 'jest';
import * as path from 'path';
import * as ts from 'typescript';
import { CELL_RULE, escapeRegExp, getCodePattern } from '../example-cells';
import { getOutline } from './feature-outline';
import {
  getCodeLocations,
  getFeatureScenarios,
  getNameScore,
  getRealPath,
  IFeatureScenario
} from './matched-tests';
import { normalizeStepText } from '../step-text';
import { Step, Result, ExampleStep } from '../types';
// import { PickleStep } from '@cucumber/messages';

type StepContext = {
  jest: {
    /** The steps of the test, in the order of the steps in the feature file. */
    stepsInOrder: (StepWithSanTitle | undefined)[];
    stepTexts: string[];
    /** How many steps have run. Cucumber skips the steps after one that did not pass. */
    stepCount: number;
    exampleIndex?: number;
    /** The title of the scenario in the tests. */
    parent: string;
    jestMappedResult?: AssertionResult;
    delegate: DelegateJest;
    /** The cell of the feature file that needs quotes to match the tests. */
    cellWithoutQuotes?: string;
    /** Whether a test file has this scenario. */
    hasTests?: boolean;
  };
};

/** Value of an example. Other expressions of the source code are kept as text. */
type ExampleValue = string | number | boolean | null;
type ExampleRow = Record<string, ExampleValue>;

type StepWithSanTitle = Omit<Step, 'examples'> & {
  examples?: ExampleRow[];
  /**
   * see: https://github.com/cucumber/cucumber-js/blob/main/docs/custom_snippet_syntaxes.md
   */
  sanitizedTitle: string;
};

/** The patterns of a step for the examples of its own scenario. */
type StepPatterns = {
  step: StepWithSanTitle;
  exact: RegExp;
  /** Also matches the text values without their quotes. */
  withMistakes: RegExp;
};

/** Characters with a meaning in Cucumber Expressions: optional text, alternatives, parameters and escapes. */
const EXPRESSION_SYNTAX = /[\\/(){}]/g;

const QUOTED_TEXT = `"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'`;

/** The name of the Cucumber parameter type for the text of the examples. */
const TEXT_TYPE = 'exampleText';

/**
 * Patterns of the source code in the examples of all the test files, such as identifiers. They have no quotes in the
 * feature file, and matching only these keeps a step from matching the text of other steps.
 */
const codePatterns = new Set<string>();

function getTextPattern(patterns: Set<string> = codePatterns): string {
  // The longest one first, because a value can be the start of another one.
  return [QUOTED_TEXT, ...[...patterns].sort((x, y) => y.length - x.length)].join('|');
}

/** The parameter types used in the step definitions, and what they match in the text of a step. */
const PARAM_PATTERNS: Record<string, string> = {
  '{float}': '(-?\\d*\\.?\\d+(?:[eE][+-]?\\d+)?)',
  '{}': '(.*)'
};
const PARAM_TYPES = /(\{exampleText\}|\{float\}|\{\})/;

function escapeExpression(text: string): string {
  return text.replace(EXPRESSION_SYNTAX, '\\$&');
}

/** Builds the RegExp that matches the same steps as an expression from `sanitizeTitle`. */
function expressionToRegExp(expression: string, textPattern: string = getTextPattern()): RegExp {
  const source = expression
    .split(PARAM_TYPES)
    .map((part) =>
      part === `{${TEXT_TYPE}}`
        ? `(${textPattern})`
        : (PARAM_PATTERNS[part] ??
          // The feature file can have the backslashes of version 0.3 too. See `normalizeStepText`.
          escapeRegExp(part.replace(/\\([\\/(){}])/g, '$1')).replace(/\/|\\[{}]/g, '\\\\?$&'))
    )
    .join('');
  return new RegExp(`^${source}$`);
}

/** The parameter type that matches every example of a column. */
function getParamType(values: ExampleValue[]): string {
  if (values.every((value) => typeof value === 'number')) {
    return '{float}';
  }
  return values.every((value) => typeof value === 'string') ? `{${TEXT_TYPE}}` : '{}';
}

/** Reads a value captured by `PARAM_PATTERNS`. */
function parseParam(value: string): ExampleValue {
  try {
    return JSON.parse(value);
  } catch {
    const number = Number(value);
    return Number.isNaN(number) ? value.replace(/^(["'])(.*)\1$/, '$2') : number;
  }
}

/** The value of a JavaScript string, where `'it\'s'` is "it's". */
function parseString(code: string): string | undefined {
  const scanner = ts.createScanner(ts.ScriptTarget.ESNext, false, undefined, code);
  const isString = scanner.scan() === ts.SyntaxKind.StringLiteral && !scanner.isUnterminated();
  return isString && scanner.getTextPos() === code.length ? scanner.getTokenValue() : undefined;
}

/** Whether the text of a step has this example value. Only text with quotes is a string. */
function isSameValue(text: string, value: ExampleValue | undefined, isCode: boolean = false): boolean {
  if (value === undefined || (isCode && value === 'undefined')) {
    return text === '' || text === 'undefined';
  } else if (isCode) {
    return new RegExp(`^(?:${getCodePattern(String(value))})$`).test(text);
  } else if (typeof value === 'string' && !new RegExp(`^(?:${QUOTED_TEXT})$`).test(text)) {
    return false;
  }
  // `parseParam` leaves the backslashes in single quotes. Existing feature files may rely on it.
  return text !== '' && (parseParam(text) === value || parseString(text) === value);
}

/** What Jest fills in the titles of `test.each()`: `$name`, `$name.key`, `$#`, `%s`, `%#` and others. */
const TITLE_PARAMS = /\$(?:#|[A-Za-z_$][\w$]*(?:\.[\w$]+)*)|%[psdifjoc#%$]/g;

/** Builds the RegExp that matches the titles that Jest reports for the title in the source code. */
function titleToRegExp(title: string): RegExp {
  const literals = title.split(TITLE_PARAMS).map(escapeRegExp);
  const params = [...title.matchAll(TITLE_PARAMS)].map(([param]) => (param === '%%' ? '%' : '.*'));
  return new RegExp(`^${literals.map((text, i) => text + (params[i] ?? '')).join('')}$`, 's');
}

/** A failure counts when several results can belong to one example, so that a report never hides it. */
function getWorstResult(results: AssertionResult[]): AssertionResult | undefined {
  return results.find((result) => result.status === 'failed') ?? results[0];
}

/** A step with a table or a text block gets it as one more parameter. Cucumber runs one step at a time. */
let hasStepArgument = false;

/** Escapes a path for the patterns of Jest. Backslashes are left alone: Jest handles the ones of Windows. */
function toPathPattern(filename: string): string {
  return `${filename.replace(/[.*+?^${}()|[\]]/g, '\\$&')}$`;
}

/**
 * Loads the Jest of the project under test. Its test environment (i.e. js-dom) and transformers are
 * installed for that version, and fail with another one.
 */
function loadJest(): { runCLI: typeof runCLI } {
  return require(require.resolve('jest', { paths: [process.cwd(), __dirname] }));
}

/** The test files loaded so far, waiting for `registerDelegates`. */
const pendingDelegates: DelegateJest[] = [];

export class DelegateJest {
  filename: string;
  steps: StepWithSanTitle[] = [];
  cachedResult: Promise<AssertionResult[]> = Promise.resolve([]);
  jestMappedResult: Result[] = [];
  private readonly patternsOfScenarios = new Map<string, StepPatterns[]>();
  /** Why Jest has no results, when it could not run the test file. */
  jestError?: string;
  constructor(filename: string) {
    this.filename = filename;
  }
  /** Takes the results of this test file from the Jest run. */
  readResults(results: AggregatedResult): AssertionResult[] {
    const filename = getRealPath(this.filename);
    const testResults = results.testResults.filter(
      ({ testFilePath }) => getRealPath(testFilePath) === filename
    );
    // The scenarios are found by their names, without the feature file and the line that generated titles end with.
    const assertions = testResults.flatMap((result) =>
      result.testResults.map((assertion) => ({ ...assertion, title: removeFeatureLink(assertion.title) }))
    );
    if (assertions.length === 0) {
      this.jestError =
        testResults.find((result) => result.failureMessage)?.failureMessage ??
        `Jest has no result for ${this.filename}. Check that the Jest config matches this file.`;
    }
    return assertions;
  }

  markStepsStatus(relatedSteps: Result[], status: Result['status']): void {
    relatedSteps.forEach((step) => {
      step.status = status;
    });
  }

  traceErrorFromMessage(msg: string, step: Pick<Step, 'pos'>): Result['status'] {
    const lines = msg.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const idxFilename = line.match(/^\s+at /) ? line.lastIndexOf(`${this.filename}:`) : -1;
      const stackPosition = line.substring(idxFilename + this.filename.length).match(/^:(\d+):(\d+)/);
      if (idxFilename === -1 || !stackPosition) {
        continue;
      } else {
        const [lineNumber, colNumber] = [Number(stackPosition[1]) - 1, Number(stackPosition[2]) - 1];
        if (
          step.pos.end.line < lineNumber ||
          (step.pos.end.line === lineNumber && step.pos.end.character < colNumber)
        ) {
          return 'passed';
        } else if (
          step.pos.start.line < lineNumber ||
          (step.pos.start.line === lineNumber && step.pos.start.character <= colNumber)
        ) {
          return 'failed';
        } else {
          return 'passed';
        }
      }
    }
  }

  sanitizeTitle(
    title: string,
    params?: ExampleRow[]
  ): {
    cucumberStepKey: string;
    stepParams?: string[];
  } {
    const stepParams: string[] = [];
    let cucumberStepKey = escapeExpression(normalizeStepText(title));

    title.match(/<[^<>]+>/g)?.forEach((p) => {
      const valKey = p.replace(/<|>/g, '');
      const examplesValues = params?.map((row) => row[valKey]).filter((value) => value !== undefined);
      if (examplesValues?.length) {
        const typeOfValue = getParamType(examplesValues);
        cucumberStepKey = cucumberStepKey.replace(escapeExpression(p), typeOfValue);
        stepParams.push(valKey);
      }
    });
    return { cucumberStepKey, stepParams: stepParams.length > 0 ? stepParams : undefined };
  }

  /** The steps of a scenario, with patterns that know only its own examples. */
  getStepPatterns(scenarioName: string): StepPatterns[] {
    let patterns = this.patternsOfScenarios.get(scenarioName);
    if (!patterns) {
      const scenario = this.steps.find((s) => s.key === 'Scenario' && s.value === scenarioName);
      const codes = new Set<string>();
      const mistakes = new Set<string>();
      scenario?.examples?.forEach((row, i) =>
        Object.keys(row).forEach((column) => {
          const value = row[column];
          if (scenario.codeColumns?.[i]?.includes(column)) {
            addCodePattern(codes, value);
          } else if (typeof value === 'string') {
            // A cell without quotes is not text, so it never has a Jest result. A message explains the mistake.
            mistakes.add(escapeRegExp(value));
          }
        })
      );
      const textPattern = getTextPattern(codes);
      const mistakesPattern = getTextPattern(new Set([...codes, ...mistakes]));
      patterns = this.steps
        .filter((step) => isDefinableStep(step) && step.parent === scenarioName)
        .map((step) => {
          const { cucumberStepKey } = this.sanitizeTitle(step.value, scenario?.examples);
          return {
            step,
            exact: expressionToRegExp(cucumberStepKey, textPattern),
            withMistakes: expressionToRegExp(cucumberStepKey, mistakesPattern)
          };
        });
      this.patternsOfScenarios.set(scenarioName, patterns);
    }
    return patterns;
  }

  /** Finds the step of the test for each step of a scenario in the feature file, and the values of its example. */
  matchSteps(
    scenarioName: string,
    stepTexts: string[]
  ): { stepsInOrder: (StepWithSanTitle | undefined)[]; values: Record<string, string> } {
    const stepsInOrder = stepTexts.map((): StepWithSanTitle | undefined => undefined);
    const values: Record<string, string> = {};
    const patterns = this.getStepPatterns(scenarioName);
    // The best matches first. The last one is for values of another type than in the tests.
    const getRegExps: ((pattern: StepPatterns) => RegExp)[] = [
      ({ exact }) => exact,
      ({ withMistakes }) => withMistakes,
      ({ step }) => expressionToRegExp(step.sanitizedTitle)
    ];
    getRegExps.forEach((getRegExp) => {
      patterns
        .filter(({ step }) => !stepsInOrder.includes(step))
        .forEach((pattern) => {
          if (!stepsInOrder.includes(undefined)) {
            return;
          }
          const regExp = getRegExp(pattern);
          const index = stepTexts.findIndex((text, i) => !stepsInOrder[i] && regExp.test(text));
          if (index === -1) {
            return;
          }
          stepsInOrder[index] = pattern.step;
          const [, ...params] = stepTexts[index].match(regExp) ?? [];
          pattern.step.stepParams?.forEach((key, i) => {
            values[key] = params[i];
          });
        });
    });
    return { stepsInOrder, values };
  }

  /**
   * Finds the title in the tests for a scenario. The title of a Scenario Outline can be the same as in the tests, i.e.
   * `add $a`, or have the names of its columns as `add <a>`.
   */
  findTitle(name: string, outlineTitle: string): string | undefined {
    const titles = [name, outlineTitle, outlineTitle.replace(/<([^<>]+)>/g, '$$$1')];
    return titles.find((title) => this.steps.some((s) => s.key === 'Scenario' && s.value === title));
  }

  /** The results of all the examples of a scenario, in their order. */
  getResults(results: AssertionResult[], title: string): AssertionResult[] {
    const sameTitle = results.filter((result) => result.title === title);
    if (sameTitle.length > 0) {
      return sameTitle;
    }
    // `add $a more` is a better match than `add $a` for the title `add 1 more`.
    const getLength = (text: string): number => text.replace(TITLE_PARAMS, '').length;
    const otherTitles = this.steps
      .filter((s) => s.key === 'Scenario' && s.value !== title && getLength(s.value) > getLength(title))
      .map((s) => titleToRegExp(s.value));
    const regExp = titleToRegExp(title);
    return results.filter(
      (result) => regExp.test(result.title) && !otherTitles.some((other) => other.test(result.title))
    );
  }

  /** Collects the steps of one test file. `registerDelegates` runs it and hands the steps to Cucumber. */
  delegateTo(transpiledSteps: Step[]): void {
    const steps = transpiledSteps.map((step) => ({ ...step, ...readKeywords(step), sanitizedTitle: '' }));
    this.steps = steps;
    const scenarios = steps.filter((step) => step.key === 'Scenario');
    scenarios.forEach(({ examples, codeColumns }) =>
      examples?.forEach((row, i) =>
        codeColumns?.[i]?.forEach((column) => addCodePattern(codePatterns, row[column]))
      )
    );

    steps.filter(isDefinableStep).forEach((step) => {
      const parent = scenarios.find((s) => s.value === step.parent);
      const { cucumberStepKey, stepParams } = this.sanitizeTitle(step.value, parent?.examples);
      step.sanitizedTitle = cucumberStepKey;
      step.stepParams = stepParams;
    });
    pendingDelegates.push(this);
  }

  /** How well this test file fits a scenario by its name, or 0 when it doesn't have the scenario or can't be used for it. */
  matchScore({ pickle, gherkinDocument }: cucumber.ITestCaseHookParameter): number {
    return this.findTitle(pickle.name, getOutline(gherkinDocument, pickle).title) === undefined
      ? 0
      : getNameScore(pickle.uri, this.filename);
  }

  /** Whether the title of `describe()` is the name of the Feature. It decides between file names that fit equally well. */
  hasFeature({ gherkinDocument }: cucumber.ITestCaseHookParameter): boolean {
    return this.steps.some((s) => s.key === 'Feature' && s.value === gherkinDocument.feature?.name);
  }

  /** Finds the Jest result of a scenario, by the values of its examples if there are any. */
  async createContext({
    pickle,
    gherkinDocument
  }: cucumber.ITestCaseHookParameter): Promise<StepContext['jest']> {
    const outline = getOutline(gherkinDocument, pickle);
    const title = this.findTitle(pickle.name, outline.title) ?? pickle.name;
    const jestScenario = this.steps.find((step) => step.key === 'Scenario' && step.value === title);
    const { examples, codeColumns } = jestScenario ?? {};

    const stepTexts = pickle.steps.map(({ text }) => text);
    const { stepsInOrder, values } = this.matchSteps(title, stepTexts);
    const findRows = (cells: Record<string, string>, rows: number[]): number[] =>
      rows.filter((row) =>
        Object.keys(cells).every((column) =>
          isSameValue(cells[column], examples?.[row][column], codeColumns?.[row]?.includes(column))
        )
      );
    const rowsOfSteps = findRows(values, [...(examples ?? []).keys()]);
    // The columns that no step has only decide between examples that are the same in the steps.
    const otherCells = Object.fromEntries(
      Object.entries(outline.cells).filter(
        ([column]) => !(column in values) && examples?.some((row) => column in row)
      )
    );
    const rowsOfCells = findRows(otherCells, rowsOfSteps);
    const rows = rowsOfCells.length > 0 ? rowsOfCells : rowsOfSteps;

    const cellWithoutQuotes =
      examples && rows.length === 0
        ? Object.keys(values).find((k) =>
            examples.some((v, row) => v[k] === values[k] && !codeColumns?.[row]?.includes(k))
          )
        : undefined;

    const results = this.getResults(await this.cachedResult, title);
    // `describe.each()` runs all the examples several times. With another number of results, their rows are not known.
    const areRowsKnown = examples && examples.length > 0 && results.length % examples.length === 0;
    return {
      stepsInOrder,
      stepTexts,
      stepCount: 0,
      parent: title,
      jestMappedResult:
        examples && rows.length === 0
          ? undefined
          : getWorstResult(
              areRowsKnown ? results.filter((_result, i) => rows.includes(i % examples.length)) : results
            ),
      delegate: this,
      cellWithoutQuotes: cellWithoutQuotes === undefined ? undefined : values[cellWithoutQuotes]
    };
  }

  /** Whether the failure happened in one of the steps, and not in a hook or because of a timeout. */
  isFailedInSteps(failureMessages: string[], scenarioName: string): boolean {
    return this.steps
      .filter((step) => isDefinableStep(step) && step.parent === scenarioName)
      .some((step) => failureMessages.some((msg) => this.traceErrorFromMessage(msg, step) === 'failed'));
  }

  /** @param pattern - a RegExp to use instead of the title of the step. */
  registerStepDefinition(step: StepWithSanTitle, pattern?: RegExp): void {
    type ICallback = Parameters<typeof fnStepDefinition>[2];
    const keyword = step.key as 'Given' | 'When' | 'Then';
    const fnStepDefinition: typeof cucumber.defineStep<StepContext> = cucumber[keyword];
    const cucumberStepKey = step.sanitizedTitle;

    const callback: ICallback = async function (...args) {
      const stepIndex = this.jest.stepCount++;
      const { delegate, jestMappedResult, cellWithoutQuotes, hasTests, parent } = this.jest;
      if (!hasTests) {
        throw new Error(`The tests of this feature do not have the scenario "${parent}".`);
      }

      if (delegate.jestError) {
        throw errorBuilder(delegate.jestError);
      } else if (cellWithoutQuotes !== undefined) {
        const cell = cellWithoutQuotes === '' ? 'An empty cell' : `The cell ${cellWithoutQuotes}`;
        throw new Error(
          `${cell} of the feature file has no quotes, but the tests have the text ${JSON.stringify(cellWithoutQuotes)}. ${CELL_RULE}`
        );
      }
      const stepInScenario = this.jest.stepsInOrder[stepIndex];
      if (!stepInScenario) {
        const text = this.jest.stepTexts[stepIndex];
        throw new Error(`The test of this scenario does not have the step "${keyword} ${text}".`);
      } else if (!jestMappedResult) {
        throw new Error(
          'Jest has no result for this scenario. Check that its title and examples are the same in the tests.'
        );
      } else if (jestMappedResult.status === 'failed') {
        if (!delegate.isFailedInSteps(jestMappedResult.failureMessages, this.jest.parent)) {
          // No step is to blame, so the first one that runs reports the failure.
          throw errorBuilder(jestMappedResult.failureMessages[0]);
        } else {
          for (let idxMsg = 0; idxMsg < jestMappedResult.failureMessages.length; idxMsg++) {
            const status = delegate.traceErrorFromMessage(
              jestMappedResult.failureMessages[idxMsg],
              stepInScenario
            );
            if (status === 'failed') {
              throw errorBuilder(jestMappedResult.failureMessages[idxMsg]);
            }
            if (status) {
              return status;
            }
          }
        }
        throw errorBuilder(jestMappedResult.failureMessages[0]);
      } else if (stepInScenario.isPending) {
        // Jest passes the test, because it has no assertion that can fail yet.
        return 'pending';
      } else {
        return jestMappedResult.status;
      }
    };

    // Cucumber compares the number of parameters, and the callback has only `...args`.
    const numberOfParams = (pattern ? countGroups(pattern) : step.stepParams?.length) ?? 0;
    Object.defineProperty(callback, 'length', { get: () => numberOfParams + (hasStepArgument ? 1 : 0) });

    // A Cucumber Expression can't have the optional backslashes, and its `{float}` does not match `1e3`.
    const needsRegExp = /\\[/{}]|\{float\}/.test(cucumberStepKey);
    fnStepDefinition(
      pattern ?? (needsRegExp ? expressionToRegExp(cucumberStepKey) : cucumberStepKey),
      callback
    );
  }
}

/** The number of values that a pattern captures. */
function countGroups(pattern: RegExp): number {
  return (new RegExp(`${pattern.source}|`).exec('')?.length ?? 1) - 1;
}

/**
 * The steps have `true`, `false` and `null` as source code. Here they are values, because source code can match in the
 * steps of all the tests files.
 */
function readKeywords({ examples, codeColumns }: Step): Pick<StepWithSanTitle, 'examples' | 'codeColumns'> {
  const isKeyword = (row: Record<string, string | number>, i: number, column: string): boolean =>
    !!codeColumns?.[i]?.includes(column) && ['true', 'false', 'null'].includes(String(row[column]));
  return {
    examples: examples?.map((row, i) =>
      Object.fromEntries(
        Object.keys(row).map((column): [string, ExampleValue] => [
          column,
          isKeyword(row, i, column) ? JSON.parse(String(row[column])) : row[column]
        ])
      )
    ),
    codeColumns: codeColumns?.map((columns, i) =>
      columns.filter((column) => !examples?.[i] || !isKeyword(examples[i], i, column))
    )
  };
}

/** Adds the pattern of source code in the examples. */
function addCodePattern(patterns: Set<string>, code: ExampleValue | undefined): void {
  patterns.add(getCodePattern(String(code)));
  if (code === 'undefined') {
    // An empty cell.
    patterns.add('');
  }
}

function isDefinableStep(step: Pick<Step, 'key'>): boolean {
  return step.key === 'Given' || step.key === 'When' || step.key === 'Then';
}

/**
 * Scenarios can share a step, but have source code in one and numbers in another. Both can match the same text, so these
 * steps get the parameter type that matches everything.
 */
function unifyParamTypes(steps: StepWithSanTitle[]): void {
  const groups = new Map<string, StepWithSanTitle[]>();
  steps
    .filter((step) => step.stepParams)
    .forEach((step) => {
      const generalTitle = step.sanitizedTitle
        .split(PARAM_TYPES)
        .map((part) => (PARAM_TYPES.test(part) ? '{}' : part));
      const key = generalTitle.join('');
      groups.set(key, [...(groups.get(key) ?? []), step]);
    });
  groups.forEach((group, generalTitle) => {
    if (new Set(group.map((step) => step.sanitizedTitle)).size > 1) {
      group.forEach((step) => {
        step.sanitizedTitle = generalTitle;
      });
    }
  });
}

/**
 * Registers each step once. Cucumber rejects a step that two definitions match, such as `a card is <state> to <person>`
 * and `a card is addressed to <person>`. Any of them can handle the step, because the scenario knows its own steps, so
 * only the first one matches it.
 */
function registerSteps(delegates: DelegateJest[], scenarios: IFeatureScenario[]): void {
  const uniqueSteps = new Map<string, StepWithSanTitle>();
  delegates
    .flatMap((delegate) => delegate.steps)
    .filter(isDefinableStep)
    .forEach((step) => {
      if (!uniqueSteps.has(step.sanitizedTitle)) {
        uniqueSteps.set(step.sanitizedTitle, step);
      }
    });
  const definitions = [...uniqueSteps.values()].map((step) => ({
    step,
    regExp: expressionToRegExp(step.sanitizedTitle),
    excluded: [] as string[]
  }));

  const [registrar] = delegates;
  const checked = new Set<string>();
  scenarios.forEach(({ name, outlineTitle, steps }) =>
    steps.forEach((text) => {
      if (checked.has(text)) {
        return;
      }
      const [first, ...others] = definitions.filter(({ regExp }) => regExp.test(text));
      others.forEach(({ excluded }) => excluded.push(text));
      if (first) {
        checked.add(text);
        return;
      }
      // A text without quotes gets its own definition, for a message that explains the mistake.
      const mistake = delegates
        .flatMap((delegate) => delegate.getStepPatterns(delegate.findTitle(name, outlineTitle) ?? name))
        .find(({ withMistakes }) => withMistakes.test(text));
      if (mistake) {
        checked.add(text);
        registrar.registerStepDefinition(mistake.step, new RegExp(`^${escapeRegExp(text)}$`));
      }
    })
  );

  definitions.forEach(({ step, regExp, excluded }) =>
    registrar.registerStepDefinition(
      step,
      excluded.length > 0
        ? new RegExp(`^(?!(?:${excluded.map(escapeRegExp).join('|')})$)${regExp.source.slice(1)}`)
        : undefined
    )
  );
}

/** Runs all the test files in one Jest, which limits how many of them run at the same time. */
function runJest(delegates: DelegateJest[]): void {
  const run = async (): Promise<AggregatedResult> => {
    const options = {
      _: delegates.map(({ filename }) => toPathPattern(filename)),
      $0: 'jest',
      // Otherwise Jest exits the process before the report is written.
      passWithNoTests: true
    } as Parameters<typeof runCLI>[0];
    return (await loadJest().runCLI(options, [process.cwd()])).results;
  };
  const running = run();
  delegates.forEach((delegate) => {
    delegate.cachedResult = running.then(
      (results) => delegate.readResults(results),
      (error) => {
        delegate.jestError = error instanceof Error ? (error.stack ?? error.message) : String(error);
        return [];
      }
    );
  });
}

/**
 * Registers the steps of all the loaded test files. Cucumber keeps one global list of step definitions,
 * so a step that several test files share must be registered only once.
 */
export function registerDelegates(): void {
  const delegates = pendingDelegates.splice(0);
  if (delegates.length === 0) {
    return;
  }

  runJest(delegates);

  // The first scenario waits for the whole Jest run, which has its own timeouts.
  cucumber.Before<StepContext>({ timeout: -1 }, async function (scenario) {
    const [best] = delegates
      .map((delegate) => ({ delegate, score: delegate.matchScore(scenario) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(b.delegate.hasFeature(scenario)) - Number(a.delegate.hasFeature(scenario))
      );
    this.jest = await best.delegate.createContext(scenario);
    this.jest.hasTests = best.score > 0;
  });

  cucumber.BeforeStep(({ pickleStep }) => {
    hasStepArgument = pickleStep.argument !== undefined;
  });

  // `jbgen report --json` shows where the code of a failed step is. The step that ran last is the one that failed.
  cucumber.AfterStep<StepContext>(function ({ testStepId, result }) {
    const step = this.jest?.stepsInOrder[this.jest.stepCount - 1];
    if (result.status === 'FAILED' && step) {
      getCodeLocations().set(testStepId, {
        file: this.jest.delegate.filename,
        line: step.pos.start.line + 1
      });
    }
  });

  const steps = delegates.flatMap((delegate) => delegate.steps).filter(isDefinableStep);
  unifyParamTypes(steps);
  if (steps.some((step) => step.sanitizedTitle.includes(`{${TEXT_TYPE}}`))) {
    cucumber.defineParameterType({
      name: TEXT_TYPE,
      regexp: new RegExp(getTextPattern()),
      useForSnippets: false
    });
  }
  registerSteps(delegates, getFeatureScenarios());
}

function errorBuilder(msg: string): Error {
  const matched = msg.match(/Error: ([^\n]+)\n(.+)/);
  const err = new Error();
  if (!matched) {
    err.message = msg;
  } else {
    err.message = matched[1];
    err.stack = matched[2];
  }
  err.message = err.message.replace(/\u001b?\[\d+m/g, '');
  return err;
}

export default DelegateJest;
