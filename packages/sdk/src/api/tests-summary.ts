import type * as messages from '@cucumber/messages';

/** The statuses of Cucumber, from the worst to the best. A scenario has the worst status of its steps. */
const STATUSES = ['failed', 'ambiguous', 'undefined', 'pending', 'skipped', 'passed'] as const;
type IStatus = (typeof STATUSES)[number];

/** How many scenarios or steps have each status. */
export interface ICounts extends Record<IStatus, number> {
  total: number;
}

/** The place of a step in the tests. */
export interface ICodeLocation {
  /** Tests file, from the folder of the command, i.e. `tests/math.test.ts`. */
  file: string;
  /** Line of the step comment, counted from 1. */
  line: number;
}

/** A scenario that fails the run. Pending scenarios do not. */
export interface IFailure {
  /** Feature file, from the folder of the command, i.e. `docs/features/math.feature`. */
  feature: string;
  /** Line of the scenario in the feature file. */
  line: number;
  /** Line of the example in the feature file, for a Scenario Outline. */
  exampleLine?: number;
  /** Name of the scenario, with the values of its example. */
  scenario: string;
  status: Exclude<IStatus, 'passed' | 'pending' | 'skipped'>;
  /** The first step with that status. A failure in a hook has none. */
  step?: { text: string; line: number };
  /** The error, without the colors of the terminal. */
  message?: string;
  /** The value that Jest expected, as Jest prints it. */
  expected?: string;
  /** The value that Jest received, as Jest prints it. */
  received?: string;
  /** The code of the failing step in the tests. */
  code?: ICodeLocation;
}

/** What `jbgen report --json` prints. */
export interface ITestsSummary {
  /** Whether no scenario failed. The same as the result of `runTests`. */
  success: boolean;
  /** The HTML reports, from the folder of the command. */
  reports: string[];
  scenarios: ICounts;
  steps: ICounts;
  failures: IFailure[];
}

interface IAstNode {
  line: number;
  keyword?: string;
}

/** The place of the code of each step that ran, by the ID of the test step in the messages of Cucumber. */
export type ICodeLocations = Map<string, ICodeLocation>;

function emptyCounts(): ICounts {
  return { total: 0, passed: 0, failed: 0, pending: 0, undefined: 0, ambiguous: 0, skipped: 0 };
}

function toStatus(status: messages.TestStepResultStatus | string): IStatus {
  const lower = String(status).toLowerCase();
  // UNKNOWN comes from a step that did not run.
  return (STATUSES as readonly string[]).includes(lower) ? (lower as IStatus) : 'skipped';
}

function worst(statuses: IStatus[]): IStatus {
  return STATUSES.find((status) => statuses.includes(status)) ?? 'passed';
}

/**
 * The message of an error without the colors of the terminal and without its stack, which only has the lines of Jest and
 * of this package. The line of the step in the tests is in `code`.
 */
function toMessage(text: string): string {
  // eslint-disable-next-line no-control-regex
  const lines = text.replace(/\u001b\[[\d;]*m/g, '').split('\n');
  const stackStart = lines.findIndex((line) => /^\s+at /.test(line));
  return (stackStart < 0 ? lines : lines.slice(0, stackStart))
    .join('\n')
    .replace(/^(Error: )+/, '')
    .trim();
}

/** The values of the `Expected:` and `Received:` lines of a message of Jest. */
function readValues(message: string): Pick<IFailure, 'expected' | 'received'> {
  const [, expected] = message.match(/^\s*Expected(?: value)?:\s*(.*)$/m) ?? [];
  const [, received] = message.match(/^\s*Received(?: value)?:\s*(.*)$/m) ?? [];
  return {
    ...(expected === undefined ? {} : { expected }),
    ...(received === undefined ? {} : { received })
  };
}

/**
 * Collects the messages of a Cucumber run, and sums them up for scripts and AI harnesses. It reads the same messages as
 * the HTML report, so both show the same results.
 */
export class TestsSummaryCollector {
  private readonly astNodes = new Map<string, IAstNode>();
  private readonly pickles = new Map<string, messages.Pickle>();
  private readonly testCases = new Map<string, messages.TestCase>();
  /** The test case of each attempt. */
  private readonly startedCases = new Map<string, string>();
  /** The results of the steps of each attempt, by the ID of the test step. */
  private readonly results = new Map<string, Map<string, messages.TestStepResult>>();
  /** The last attempt of each test case. */
  private readonly finished = new Map<string, string>();

  /** Pass it to `runCucumber` as its `onMessage`. */
  readonly onMessage = (envelope: messages.Envelope): void => {
    if (envelope.gherkinDocument) {
      this.readDocument(envelope.gherkinDocument);
    } else if (envelope.pickle) {
      this.pickles.set(envelope.pickle.id, envelope.pickle);
    } else if (envelope.testCase) {
      this.testCases.set(envelope.testCase.id, envelope.testCase);
    } else if (envelope.testCaseStarted) {
      this.startedCases.set(envelope.testCaseStarted.id, envelope.testCaseStarted.testCaseId);
      this.results.set(envelope.testCaseStarted.id, new Map());
    } else if (envelope.testStepFinished) {
      const { testCaseStartedId, testStepId, testStepResult } = envelope.testStepFinished;
      this.results.get(testCaseStartedId)?.set(testStepId, testStepResult);
    } else if (envelope.testCaseFinished && !envelope.testCaseFinished.willBeRetried) {
      const testCaseId = this.startedCases.get(envelope.testCaseFinished.testCaseStartedId);
      if (testCaseId) {
        this.finished.set(testCaseId, envelope.testCaseFinished.testCaseStartedId);
      }
    }
  };

  private readDocument({ feature }: messages.GherkinDocument): void {
    const addSteps = (steps: readonly messages.Step[]): void =>
      steps.forEach((step) =>
        this.astNodes.set(step.id, { line: step.location.line, keyword: step.keyword })
      );
    const addChildren = (children: readonly (messages.FeatureChild | messages.RuleChild)[]): void =>
      children.forEach((child) => {
        if (child.background) {
          addSteps(child.background.steps);
        }
        if (child.scenario) {
          this.astNodes.set(child.scenario.id, { line: child.scenario.location.line });
          addSteps(child.scenario.steps);
          child.scenario.examples.forEach((examples) =>
            examples.tableBody.forEach((row) => this.astNodes.set(row.id, { line: row.location.line }))
          );
        }
        if ('rule' in child && child.rule) {
          addChildren(child.rule.children);
        }
      });
    addChildren(feature?.children ?? []);
  }

  /**
   * @param success - what Cucumber returned.
   * @param reports - the HTML reports, from the folder of the command.
   * @param codeLocations - the place of the code of the steps in the tests.
   * @param toPath - makes a path relative to the folder of the command.
   */
  getSummary(
    success: boolean,
    reports: string[],
    codeLocations: ICodeLocations,
    toPath: (file: string) => string
  ): ITestsSummary {
    const scenarios = emptyCounts();
    const steps = emptyCounts();
    const failures: IFailure[] = [];

    this.finished.forEach((testCaseStartedId, testCaseId) => {
      const testCase = this.testCases.get(testCaseId);
      const pickle = testCase && this.pickles.get(testCase.pickleId);
      const results = this.results.get(testCaseStartedId);
      if (!testCase || !pickle || !results) {
        return;
      }
      const testSteps = testCase.testSteps.map((testStep) => ({
        testStep,
        result: results.get(testStep.id),
        status: toStatus(results.get(testStep.id)?.status ?? 'UNKNOWN')
      }));
      const status = worst(testSteps.map((step) => step.status));
      scenarios.total++;
      scenarios[status]++;
      testSteps
        .filter(({ testStep }) => testStep.pickleStepId)
        .forEach((step) => {
          steps.total++;
          steps[step.status]++;
        });

      if (status !== 'failed' && status !== 'ambiguous' && status !== 'undefined') {
        return;
      }
      const [scenarioId, exampleId] = pickle.astNodeIds;
      const failed = testSteps.find((step) => step.status === status);
      const pickleStep = pickle.steps.find(({ id }) => id === failed?.testStep.pickleStepId);
      const astStep = pickleStep && this.astNodes.get(pickleStep.astNodeIds[0]);
      const message = failed?.result?.message ? toMessage(failed.result.message) : undefined;
      const code = failed && codeLocations.get(failed.testStep.id);
      failures.push({
        feature: toPath(pickle.uri),
        line: this.astNodes.get(scenarioId)?.line ?? 0,
        ...(exampleId && this.astNodes.has(exampleId)
          ? { exampleLine: this.astNodes.get(exampleId)?.line }
          : {}),
        scenario: pickle.name,
        status,
        ...(pickleStep && astStep
          ? {
              step: { text: `${astStep.keyword?.trim() ?? ''} ${pickleStep.text}`.trim(), line: astStep.line }
            }
          : {}),
        ...(message ? { message, ...readValues(message) } : {}),
        ...(code && status === 'failed' ? { code } : {})
      });
    });

    return { success, reports, scenarios, steps, failures };
  }
}
