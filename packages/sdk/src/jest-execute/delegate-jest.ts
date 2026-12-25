/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/consistent-type-assertions */
/* eslint-disable @ttfe/@typescript-eslint/no-unnecessary-condition */
import type { AggregatedResult, AssertionResult } from '@jest/test-result';
import * as cucumber from '@cucumber/cucumber';
import type { runCLI } from 'jest';
import * as path from 'path';
import { CELL_RULE, escapeRegExp, getCodePattern } from '../example-cells';
import { Step, Result, ExampleStep, ExampleValue } from '../types';
// import { PickleStep } from '@cucumber/messages';

type StepContext = {
  jest: {
    stepIndex: Record<string, number>;
    exampleIndex?: number;
    parent: string;
    jestMappedResult?: AssertionResult;
    delegate: DelegateJest;
    /** The cell of the feature file that needs quotes to match the tests. */
    cellWithoutQuotes?: string;
  };
};

type StepWithSanTitle = Step & {
  /**
   * see: https://github.com/cucumber/cucumber-js/blob/main/docs/custom_snippet_syntaxes.md
   */
  sanitizedTitle: string;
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

/**
 * Patterns of the text values without their quotes. A cell without quotes is not text, so it never has a Jest result.
 * The step still has to match, for a message that explains the mistake.
 */
const mistakePatterns = new Set<string>();

function getTextPattern(): string {
  // The longest one first, because a value can be the start of another one.
  return [QUOTED_TEXT, ...[...codePatterns, ...mistakePatterns].sort((x, y) => y.length - x.length)].join(
    '|'
  );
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
function expressionToRegExp(expression: string): RegExp {
  const source = expression
    .split(PARAM_TYPES)
    .map((part) =>
      part === `{${TEXT_TYPE}}`
        ? `(${getTextPattern()})`
        : (PARAM_PATTERNS[part] ?? escapeRegExp(part.replace(/\\([\\/(){}])/g, '$1')))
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

/** Whether the text of a step has this example value. Only text with quotes is a string. */
function isSameValue(text: string, value: ExampleValue | undefined, isCode: boolean = false): boolean {
  if (value === undefined || (isCode && value === 'undefined')) {
    return text === '' || text === 'undefined';
  } else if (isCode) {
    return new RegExp(`^(?:${getCodePattern(String(value))})$`).test(text);
  } else if (typeof value === 'string' && !new RegExp(`^(?:${QUOTED_TEXT})$`).test(text)) {
    return false;
  }
  return text !== '' && parseParam(text) === value;
}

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
  /** Why Jest has no results, when it could not run the test file. */
  jestError?: string;
  constructor(filename: string) {
    this.filename = filename;
  }
  jesting(projects: string[], target?: string): ReturnType<typeof runCLI> {
    const options = {
      _: projects,
      $0: 'jest',
      // Otherwise Jest exits the process before the report is written.
      passWithNoTests: true
    } as Parameters<typeof runCLI>[0];
    if (target) {
      options.testNamePattern = target;
    }
    return loadJest().runCLI(options, [process.cwd()]);
  }
  async main(gherkinMap: Step[] = []): Promise<AssertionResult[]> {
    try {
      const { results } = await this.jesting([toPathPattern(this.filename)]);
      const transformed = this.transformResult(results, gherkinMap);
      if (transformed.length === 0) {
        this.jestError =
          results.testResults.find((result) => result.failureMessage)?.failureMessage ??
          `Jest has no result for ${this.filename}. Check that the Jest config matches this file.`;
      }
      return transformed;
    } catch (error) {
      this.jestError = error instanceof Error ? (error.stack ?? error.message) : String(error);
      return [];
    }
  }

  transformResult(aggregatedResult: AggregatedResult | null, gherkinMap: Step[] = []): AssertionResult[] {
    if (!aggregatedResult) {
      return [];
    }
    const resultInGherkin: AssertionResult[] = [];
    aggregatedResult.testResults.forEach((result) =>
      result.testResults.forEach((assertionResult) => {
        // const stepType = assertionResult.title.match(/^(When|Then|Given)\s(.+)/);
        // const relatedSteps: Result[] = [];
        // gherkinMap.forEach(step => {
        //   if (step.host === assertionResult.title) {
        //     relatedSteps.push(step);
        //   } else if (stepType && step.key == stepType[1] && step.value === stepType[2]) {
        //     relatedSteps.push(step);
        //   }
        // });

        // if (assertionResult.status === 'passed') {
        //   this.markStepsStatus(relatedSteps, 'passed');
        // } else if (assertionResult.status === 'skipped') {
        //   this.markStepsStatus(relatedSteps, 'skipped');
        // } else if (assertionResult.status === 'failed') {
        //   // console.log('-----', relatedSteps, assertionResult.title)
        //   assertionResult.failureMessages.forEach(msg => {
        //     this.traceErrorFromMessage(msg, relatedSteps);
        //   });
        // } else {
        //   this.markStepsStatus(relatedSteps, null);

        // }
        // resultInGherkin.push(...relatedSteps);

        resultInGherkin.push(assertionResult);
      })
    );
    return resultInGherkin;
  }

  markStepsStatus(relatedSteps: Result[], status: Result['status']): void {
    relatedSteps.forEach((step) => {
      step.status = status;
    });
  }

  traceErrorFromMessage(msg: string, step: Step): Result['status'] {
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
    params?: ExampleStep['examples']
  ): {
    cucumberStepKey: string;
    stepParams?: string[];
  } {
    const stepParams: string[] = [];
    let cucumberStepKey = escapeExpression(title);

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

  matchStepName(
    jestStep: StepWithSanTitle,
    pickleSteps: { text: string }[],
    callback: (values: string[], idx: number) => boolean | void
  ): void {
    const regex = expressionToRegExp(jestStep.sanitizedTitle);
    for (let i = 0; i < pickleSteps.length; i++) {
      const pickleStep = pickleSteps[i];
      const matchExp = pickleStep.text.match(regex);
      if (matchExp) {
        const [_fullText, ...values] = matchExp;
        if (callback(values, i)) {
          return;
        }
      }
    }
  }

  dedupeStepName(
    dedupe: { text: string; step: StepWithSanTitle }[]
  ): { text: string; step: StepWithSanTitle }[] {
    const paramSteps = [...dedupe.filter((v) => v.step.stepParams)];
    paramSteps.forEach(({ step }) => {
      this.matchStepName(step, dedupe, (values, idx) => {
        dedupe[idx].step.sanitizedTitle = step.sanitizedTitle;
        dedupe[idx].step.stepParams = dedupe[idx].step.stepParams ?? new Array(step.stepParams?.length);
      });
    });
    return dedupe.filter(
      (v, i) => i === dedupe.findIndex((predicate) => predicate.step.sanitizedTitle === v.step.sanitizedTitle)
    );
  }

  /** Collects the steps of one test file and starts its Jest run. `registerDelegates` hands them to Cucumber. */
  delegateTo(steps: StepWithSanTitle[]): void {
    this.steps = steps;
    this.cachedResult = this.main(steps);
    const scenarios = steps.filter((step) => step.key === 'Scenario');
    scenarios.forEach(({ examples, codeColumns }) =>
      examples?.forEach((row, i) => {
        Object.keys(row).forEach((column) => {
          const value = row[column];
          if (typeof value === 'string' && !codeColumns?.[i]?.includes(column)) {
            mistakePatterns.add(escapeRegExp(value));
          }
        });
        codeColumns?.[i]?.forEach((column) => {
          codePatterns.add(getCodePattern(String(row[column])));
          if (row[column] === 'undefined') {
            // An empty cell.
            codePatterns.add('');
          }
        });
      })
    );

    steps.filter(isDefinableStep).forEach((step) => {
      const parent = scenarios.find((s) => s.value === step.parent);
      const { cucumberStepKey, stepParams } = this.sanitizeTitle(step.value, parent?.examples);
      step.sanitizedTitle = cucumberStepKey;
      step.stepParams = stepParams;
    });
    pendingDelegates.push(this);
  }

  /**
   * How well this test file fits a scenario, or 0 when it doesn't have the scenario at all.
   * Test files can share scenario names, so the file name decides first, then the Feature name.
   */
  matchScore({ pickle, gherkinDocument }: cucumber.ITestCaseHookParameter): number {
    if (!this.steps.some((s) => s.key === 'Scenario' && s.value === pickle.name)) {
      return 0;
    }
    const featureFile = path.basename(pickle.uri, '.feature');
    const testFile = path.basename(this.filename);
    let score = 1;
    if (testFile.replace(/(\.(test|spec))?\.[^.]+$/, '') === featureFile) {
      score += 4;
    } else if (testFile.includes(featureFile)) {
      score += 2;
    }
    if (this.steps.some((s) => s.key === 'Feature' && s.value === gherkinDocument.feature?.name)) {
      score += 1;
    }
    return score;
  }

  /** Finds the Jest result of a scenario, by the values of its examples if there are any. */
  async createContext({ pickle }: cucumber.ITestCaseHookParameter): Promise<StepContext['jest']> {
    const { steps } = this;
    const jestScenario = steps.find((step) => step.key === 'Scenario' && step.value === pickle.name);

    const examplesScenario: Record<string, string> = {};
    const pickleSteps = [...pickle.steps];
    const relatedSteps = steps.filter((s) => s.parent === pickle.name);
    relatedSteps.forEach((jestStep) => {
      const keys = jestStep.stepParams;
      if (!keys) {
        return;
      }

      this.matchStepName(jestStep, pickleSteps, (values, idx) => {
        values.forEach((v, i) => {
          if (keys[i]) {
            examplesScenario[keys[i]] = v;
          }
        });

        pickleSteps.splice(idx, 1);
        return true;
      });
    });
    const exampleIndex = jestScenario?.examples?.findIndex((v, row) => {
      for (const k in examplesScenario) {
        if (!isSameValue(examplesScenario[k], v[k], jestScenario.codeColumns?.[row]?.includes(k))) {
          return false;
        }
      }
      return true;
    });

    const cellWithoutQuotes =
      exampleIndex === -1
        ? Object.keys(examplesScenario).find((k) =>
            jestScenario?.examples?.some(
              (v, row) => v[k] === examplesScenario[k] && !jestScenario.codeColumns?.[row]?.includes(k)
            )
          )
        : undefined;

    const result = await this.cachedResult;
    const arrJestMappedResult = result.filter((r) => r.title === pickle.name);
    return {
      stepIndex: {},
      exampleIndex,
      parent: pickle.name,
      jestMappedResult:
        exampleIndex === undefined
          ? // The examples are not known, so a failure of any of them counts.
            (arrJestMappedResult.find((r) => r.status === 'failed') ?? arrJestMappedResult[0])
          : arrJestMappedResult[exampleIndex],
      delegate: this,
      cellWithoutQuotes: cellWithoutQuotes === undefined ? undefined : examplesScenario[cellWithoutQuotes]
    };
  }

  /** Whether the failure happened in one of the steps, and not in a hook or because of a timeout. */
  isFailedInSteps(failureMessages: string[], scenarioName: string): boolean {
    return this.steps
      .filter((step) => isDefinableStep(step) && step.parent === scenarioName)
      .some((step) => failureMessages.some((msg) => this.traceErrorFromMessage(msg, step) === 'failed'));
  }

  registerStepDefinition(step: StepWithSanTitle): void {
    type ICallback = Parameters<typeof fnStepDefinition>[2];
    const keyword = step.key as 'Given' | 'When' | 'Then';
    const fnStepDefinition: typeof cucumber.defineStep<StepContext> = cucumber[keyword];
    const cucumberStepKey = step.sanitizedTitle;

    const callback: ICallback = async function (...args) {
      // console.log('=====call=====', step.key, cucumberStepKey)

      this.jest.stepIndex[cucumberStepKey] = (this.jest.stepIndex[cucumberStepKey] ?? -1) + 1;
      const { delegate, jestMappedResult, cellWithoutQuotes } = this.jest;
      const stepInScenario = delegate.steps.filter((s) => {
        return s.parent === this.jest?.parent && s.sanitizedTitle === cucumberStepKey;
      })[this.jest.stepIndex[cucumberStepKey]] as StepWithSanTitle | undefined;
      if (!stepInScenario) {
        throw new Error(`The test of this scenario does not have the step "${keyword} ${step.value}".`);
      }

      if (delegate.jestError) {
        throw errorBuilder(delegate.jestError);
      } else if (cellWithoutQuotes !== undefined) {
        const cell = cellWithoutQuotes === '' ? 'An empty cell' : `The cell ${cellWithoutQuotes}`;
        throw new Error(
          `${cell} of the feature file has no quotes, but the tests have the text ${JSON.stringify(cellWithoutQuotes)}. ${CELL_RULE}`
        );
      } else if (!jestMappedResult) {
        throw new Error(
          'Jest has no result for this scenario. Check that its title and examples are the same in the tests.'
        );
      } else if (jestMappedResult.status === 'failed') {
        if (!delegate.isFailedInSteps(jestMappedResult.failureMessages, this.jest.parent)) {
          // No step is to blame, so the first one that runs reports the failure.
          throw errorBuilder(jestMappedResult.failureMessages[0]);
        } else if (stepInScenario.host) {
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

    if (step.stepParams) {
      Object.defineProperty(callback, 'length', {
        value: step.stepParams.length
      });
    }
    // console.log('=====regi=====', step.key, cucumberStepKey)

    fnStepDefinition(cucumberStepKey, callback);
  }
}

function isDefinableStep(step: Step): boolean {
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
 * Registers the steps of all the loaded test files. Cucumber keeps one global list of step definitions,
 * so a step that several test files share must be registered only once.
 */
export function registerDelegates(): void {
  const delegates = pendingDelegates.splice(0);
  if (delegates.length === 0) {
    return;
  }

  // The first scenario waits for the whole Jest run, which has its own timeouts.
  cucumber.Before<StepContext>({ timeout: -1 }, async function (scenario) {
    const delegate = delegates.reduce((best, current) =>
      current.matchScore(scenario) > best.matchScore(scenario) ? current : best
    );
    this.jest = await delegate.createContext(scenario);
  });

  const definitions = delegates
    .flatMap((delegate) => delegate.steps)
    .filter(isDefinableStep)
    .map((step) => ({ text: step.value, step }));
  unifyParamTypes(definitions.map(({ step }) => step));
  if (definitions.some(({ step }) => step.sanitizedTitle.includes(`{${TEXT_TYPE}}`))) {
    cucumber.defineParameterType({
      name: TEXT_TYPE,
      regexp: new RegExp(getTextPattern()),
      useForSnippets: false
    });
  }
  const [registrar] = delegates;
  registrar.dedupeStepName(definitions).forEach(({ step }) => registrar.registerStepDefinition(step));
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
