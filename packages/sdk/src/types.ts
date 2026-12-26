import * as ts from 'typescript';

/**
 * Step key enumeration. Gherkin keywords.
 */
export type IStepKey = 'Given' | 'When' | 'Then' | 'Examples' | 'Scenario' | 'Feature';

/**
 * Value of an Examples cell. Other expressions of the source code are kept as text.
 */
export type ExampleValue = string | number | boolean | null;

/**
 * Interface of Step.
 */
export type IStep = {
  /** Parameters the step referenced */
  stepParams?: string[];
  /** The step only has the `return 'pending'` of the generated template, so it is not implemented yet. */
  isPending?: boolean;
  /** Gherkin keyword */
  key: IStepKey;
  /** The keyword of the comment when it continues the step before it. `key` has the keyword of that step. */
  conjunction?: 'And' | 'But' | '*';
  value: string;
  /**
   * Examples data for Scenario Outline.
   * Undefined if not an Outline Scenario.
   */
  examples?: Array<Record<string, ExampleValue>>;
  /**
   * For each row of `examples`, the columns whose value is source code, such as an identifier, and not a string.
   */
  codeColumns?: string[][];
  /**
   * Removed special characters from the title to make it suitable for file names or identifiers.
   */
  sanitizedTitle?: string;
  pos: {
    /**
     * Line and character position in source file.
     * For Scenario, position is at the start bracket of the function body.
     *   `test('...', () => {<-- start ... end -->})`
     * For Step, position is at the start of the comment keyword.
     *   `\n<-- start // @Given ... \n ... \n end -->`
     */
    start: {
      line: number;
      character: number;
      pos: number;
    };
    /**
     * Line and character position in source file where the step ends.
     */
    end: {
      line: number;
      character: number;
      pos: number;
    };
  };
  /**
   * Host Scenario title.
   */
  host?: string;
  /**
   * Host Scenario sanitized title.
   */
  parent?: string;
  sourceCode?: {
    /**
     * For Scenario, full text of the `test('...', () => {...})` function declaration.
     * Includes the body and its wrappings, which is not the same as `this.pos`
     *
     */
    fullText: string;
    /**
     * Accessed variables or any identifiers inside the step.
     */
    imports?: string[];
    /**
     * Declared variables or any identifiers inside the step.
     */
    exports?: string[];
    /**
     * The TypeScript statements inside the step.
     */
    statements?: ts.Statement[];
    /**
     * The comments after the last statement. They start with the step comment when the step has no code.
     */
    comment?: string;
  };
};

/**
 * Example Step interface, extends IStep.
 */
export type ExampleStep = {
  key: 'Examples' | 'Scenario';
  examples: Array<Record<string, ExampleValue>>;
} & IStep;

export type Step = ExampleStep | IStep;

export type Result = Step & {
  status?: 'passed' | 'skipped' | 'failed';
  errors?: string[];
};
