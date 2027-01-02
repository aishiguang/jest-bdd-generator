/* eslint-disable @typescript-eslint/no-unused-vars */
import * as ts from 'typescript';
import { addFeatureLink, hasFeatureLink } from '../feature-link';
import { AstBuilder, GherkinClassicTokenMatcher, Parser /*, compile */ } from '@cucumber/gherkin';
import { GherkinDocument, IdGenerator, Scenario, TableCell /*, PickleStep */ } from '@cucumber/messages';
import { JestToGherkin } from '../jest-to-gherkin/JestToGherkin';
import { skipDividerLines } from '../divider-lines';
import { CELL_RULE, getCodePattern, isUnknownIdentifier, toExpression } from '../example-cells';
import { normalizeStepText } from '../step-text';
import { ExampleStep, Step } from '../types';
import {
  applyEdits,
  editFunction,
  findCall,
  getBlock,
  getEndOfLineComments,
  getFunction,
  getOuterDescribe,
  getParameters,
  getStartWithComments,
  getStatementCode,
  getTestFunctionName,
  ISourceEdit,
  isInside
} from './tests-source';

export * from '../types';

// Not `uuid()`: it needs `crypto.randomUUID`, which browsers only have on HTTPS pages.
const newId = IdGenerator.incrementing();
const builder = new AstBuilder(newId);
const matcher = new GherkinClassicTokenMatcher();
skipDividerLines(matcher);
const parser = new Parser(builder, matcher);

/** The source code of a cell of `Examples`. */
function getCellExpression({ value, location }: TableCell, hasJsx: boolean): string {
  const expression = toExpression(value, hasJsx);
  if (expression === undefined) {
    throw new Error(
      `(${location.line}:${location.column ?? 1}): the example ${value} is not valid. Write ${JSON.stringify(value)} if it is text. ` +
        (!hasJsx && toExpression(value, true) ? 'A React element needs a .test.tsx file. ' : '') +
        CELL_RULE
    );
  }
  return expression;
}

function isIdentifier(name: string): boolean {
  return /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(name);
}

/** A variable name for a column of `Examples`, i.e. `myKey` for "my key". */
function toVariableName(column: string): string {
  const name = column
    .replace(/[^\p{ID_Continue}$]+(.)?/gu, (_match, next?: string) => next?.toUpperCase() ?? '')
    .replace(/^(?![\p{ID_Start}$_])/u, '_');
  // Reserved words, such as `class`, can't be variables.
  const token = ts.createScanner(ts.ScriptTarget.ESNext, true, undefined, name).scan();
  const isReserved =
    (token >= ts.SyntaxKind.FirstReservedWord && token <= ts.SyntaxKind.LastFutureReservedWord) ||
    token === ts.SyntaxKind.AwaitKeyword;
  return isReserved ? `_${name}` : name;
}

/** The code of a step that is not implemented yet. */
const TODO = [`  // TODO: implement assertions here;`, `  return 'pending';`, ``];

/** A step that `jbgen testfile` wrote, and nobody changed. */
const TEMPLATE = /^\s*\/\/@[^\n]+\s+\/\/ TODO: implement assertions here;?\s+return ['"]pending['"];?\s*$/;

/** A test of the source code, and the scenario that it implements. */
type OwnTest = { scenario: Step; call: ts.CallExpression };

/** A part of the body of a test. `ownIndex` is the position of its step in the source code. */
type BodyPart = { code: string; ownIndex?: number };

type ExampleRow = { column: string; cell: TableCell }[];

function isStep({ key }: Step): boolean {
  return key === 'Given' || key === 'When' || key === 'Then';
}

/** The code of the steps of a test, and the code before its first step. */
function getOwnCode(
  source: string,
  block: ts.Block,
  scenario: Step,
  ownSteps: Step[]
): {
  leadingCode: string;
  stepCodes: string[];
} {
  const statements = [...block.statements];
  const used = new Set<ts.Statement>();
  const getCode = (ownStatements: ts.Statement[], comment: string = ''): string => {
    // The other statements are in a block, such as `if`, and are a part of its code.
    const newStatements = statements.filter((a) => ownStatements.includes(a) && !used.has(a));
    newStatements.forEach((a) => used.add(a));
    const code = newStatements.map((a) => getStatementCode(source, a, a === statements[0])).join('');
    // The comments after the last statement start with the ones in its line, which are already there.
    const { end } = block.statements;
    const behind = statements.length > 0 ? source.substring(end, getEndOfLineComments(source, end)) : '';
    return `${code}${behind && comment.startsWith(behind) ? comment.slice(behind.length) : comment}`;
  };
  const firstStep = ownSteps[0]?.pos.start.pos ?? block.end;
  const leadingCode = getCode(
    // It is all the code when the test has no step comments, and can be around a step: `try { //@Given ...`.
    statements.filter((a) => a.getStart() < firstStep),
    scenario.sourceCode?.comment
  );
  const stepCodes = ownSteps.map(({ sourceCode }) =>
    getCode(sourceCode?.statements ?? [], sourceCode?.comment)
  );
  return { leadingCode, stepCodes };
}

/** Whether the examples of the tests have the values of the feature file, maybe with another format. */
function hasSameExamples(
  { examples = [], codeColumns }: Partial<ExampleStep>,
  rows: ExampleRow[],
  hasJsx: boolean
): boolean {
  return (
    examples.length === rows.length &&
    rows.every((row, i) => {
      const columns = new Set([...Object.keys(examples[i]), ...row.map(({ column }) => column)]);
      return Array.from(columns).every((column) => {
        const cell = row.find((item) => item.column === column)?.cell;
        const value = examples[i][column];
        if (!cell || value === undefined) {
          return false;
        }
        const code = codeColumns?.[i]?.includes(column) ? String(value) : JSON.stringify(value);
        return new RegExp(`^${getCodePattern(getCellExpression(cell, hasJsx))}$`).test(code);
      });
    })
  );
}

/** Finds the test of a scenario. The title of `test.each()` can have `$a` where the feature file has `<a>`. */
function findScenario(steps: Step[], name: string): Step | undefined {
  const titles = [name, name.replace(/<([^<>]+)>/g, '$$$1')];
  return titles
    .flatMap((title) => steps.find((s) => s.key === 'Scenario' && s.value === title) ?? [])
    .shift();
}

/** Makes code safe to be placed inside of a block comment. */
function escapeComment(code: string): string {
  return code.replace(/\*\//g, '*\\/');
}

/** A step of a feature file that the test of its scenario doesn't have. */
export interface IMissingStep {
  /** The title of the test. */
  title: string;
  step: string;
}

export class TestGeneratorFromSource {
  /**
   * Jest to Gherkin transpiler instance, which compiles TypeScript testing code in Jest.
   * `compileKnownStepsFromSource` method fills this property.
   */
  transpiler?: JestToGherkin;
  /**
   * TypeScript testing code in Jest
   */
  source!: string;
  /**
   * Identifiers in the `Examples` of the last generated tests that the source code doesn't have. The generated tests
   * fail until they are defined or imported.
   */
  unknownIdentifiers: string[] = [];
  /**
   * Path of the feature file, i.e. `docs/features/math.feature`. The titles of new tests end with it and the line of
   * their scenario. Without it, the title is the name of the scenario only.
   */
  featurePath?: string;
  /**
   * Read Gherkin source code and generate GherkinDocument object.
   * @param gherkinDoc string of Gherkin soucecode.
   * @returns GherkinDocument object.
   */
  compileGherkinFromSource(gherkinDoc: string): GherkinDocument {
    const gherkinDocument = parser.parse(gherkinDoc);
    return gherkinDocument;
    // return compile(gherkinDocument, 'uri.feature', newId);
  }

  /** Whether the tests can have React elements. */
  private get hasJsx(): boolean {
    return !!this.transpiler?.fileName.endsWith('.tsx');
  }

  /** Whether a feature file has scenarios. */
  hasScenarios(gherkinSource: string): boolean {
    const { feature } = this.compileGherkinFromSource(gherkinSource);
    const children = feature?.children.flatMap((child) => child.rule?.children ?? [child]) ?? [];
    return children.some((child) => child.scenario);
  }

  /**
   * Get steps details from source code. Includes statements, position, accessed variables, defined indentifiers
   * @param source TypeScript source code in Jest
   * @param fileName name of the tests file. JSX needs the extension `.test.tsx`.
   * @returns Array of Steps extracted from the source code.
   */
  compileKnownStepsFromSource(
    source: string,
    fileName: string = 'pathTestInput.test.ts'
  ): JestToGherkin['output'] {
    this.source = source;
    const _piler = new JestToGherkin();
    _piler.fileName = fileName;
    const o = _piler.transpile(source, { fileName }).outputText;
    this.transpiler = _piler;
    return _piler.output;
  }

  /**
   * @deprecated
   * Generate Jest testing. Use `generateJestFromGherkin` instead.
   * If a step is given source code `statements`, it will use it.
   * If there are same step definitions in other scenarios without source code, it will reference them with comments.
   * @param steps array of Steps extracted from source code.
   * @param gherkinSource source Gherkin text.
   * @returns Jest testing code in TypeScript, or undefined if cannot find the Feature definition.
   */
  generateGherkinFromSource(steps: Step[], gherkinSource: string): string | undefined {
    return this.generateJestFromGherkin(steps, gherkinSource);
  }

  /**
   * Generate Jest testing.
   * If a step is given source code `statements`, it will use it.
   * If there are same step definitions in other scenarios without source code, it will reference them with comments.
   * @param steps array of Steps extracted from source code.
   * @param gherkinSource source Gherkin text.
   * @param stepsOfOtherFiles steps of other tests files of this Feature. They are reused, but their scenarios are not
   * generated again.
   * @returns Jest testing code in TypeScript, or undefined if cannot find the Feature definition. It is empty when the
   * other files have all the scenarios.
   */
  generateJestFromGherkin(
    steps: Step[],
    gherkinSource: string,
    stepsOfOtherFiles: Step[] = []
  ): string | undefined {
    const plan = this.compileGherkinFromSource(gherkinSource);
    this.unknownIdentifiers = [];

    if (!plan.feature) {
      return undefined;
    }

    const scenarios = plan.feature.children
      .flatMap((child) => child.rule?.children ?? [child])
      .flatMap(({ scenario }) => scenario ?? []);
    const ownTests = scenarios.map((scenario) => this.findTest(steps, scenario));
    const isMissing = scenarios.map(({ name }, i) => !ownTests[i] && !findScenario(stepsOfOtherFiles, name));
    if (scenarios.length > 0 && !ownTests.some(Boolean) && !isMissing.includes(true)) {
      return '';
    }

    const knownSteps = [...steps, ...stepsOfOtherFiles];
    const sourceFile = this.transpiler?.sourceFile;
    const feature = steps.find((s) => s.key === 'Feature' && s.value === plan.feature?.name);
    const [firstTest] = ownTests.flatMap((test) => test ?? []);
    const describe =
      (feature && sourceFile && findCall(sourceFile, feature)) ??
      (firstTest && getOuterDescribe(firstTest.call));
    const describeBlock = getBlock(describe);

    if (!sourceFile || !describe || !describeBlock) {
      return [
        this.getImports(),
        '',
        `describe(${JSON.stringify(plan.feature.name)}, () => {`,
        ...scenarios
          .filter((_scenario, i) => isMissing[i])
          .map((scenario) => this.generateTest(scenario, knownSteps)),
        '});'
      ].join('\n');
    }

    // Only the tests of the scenarios are changed, and everything else in the file stays as it is.
    const edits = scenarios.flatMap((scenario, i) => {
      const test = ownTests[i];
      if (test) {
        return this.updateTest(test, scenario, steps, knownSteps);
      } else if (!isMissing[i]) {
        return [];
      }
      const start = this.getPositionOfNewTest(describeBlock, ownTests, i);
      return [{ start, end: start, text: `\n\n${this.generateTest(scenario, knownSteps)}\n\n` }];
    });
    const [title] = describe.arguments;
    const isOnlyBlock = steps.filter((s) => s.key === 'Feature').length === 1;
    if (!feature && isOnlyBlock && ts.isStringLiteralLike(title)) {
      // The feature has another name now.
      edits.push({ start: title.getStart(), end: title.end, text: JSON.stringify(plan.feature.name) });
    }
    return applyEdits(this.source, edits);
  }

  /**
   * Finds the steps of a feature that its tests don't have. Scenarios without any test are left out.
   * @param steps steps of the tests files of this feature.
   * @param gherkinSource source Gherkin text.
   */
  findMissingSteps(steps: Step[], gherkinSource: string): IMissingStep[] {
    const { feature } = this.compileGherkinFromSource(gherkinSource);
    const scenarios = (feature?.children ?? [])
      .flatMap((child) => child.rule?.children ?? [child])
      .flatMap(({ scenario }) => scenario ?? []);
    return scenarios.flatMap((scenario) => {
      const title = findScenario(steps, scenario.name)?.value;
      return title === undefined
        ? []
        : scenario.steps
            .filter(({ text }) => {
              const criteria = normalizeStepText(text);
              return !steps.some((s) => s.parent === title && normalizeStepText(s.value) === criteria);
            })
            .map(({ keyword, text }) => ({ title, step: `${keyword}${text}` }));
    });
  }

  /** Finds the test of a scenario. */
  private findTest(steps: Step[], { name }: Scenario): OwnTest | undefined {
    const sourceFile = this.transpiler?.sourceFile;
    const scenario = findScenario(steps, name);
    const call = scenario && sourceFile && findCall(sourceFile, scenario);
    return call && { scenario, call };
  }

  /** New tests have the place of their scenario in the feature file: next to the tests of the closest scenarios. */
  private getPositionOfNewTest(block: ts.Block, ownTests: (OwnTest | undefined)[], index: number): number {
    const findStatement = (tests: (OwnTest | undefined)[]): ts.Statement | undefined =>
      tests
        .flatMap((test) => block.statements.find((statement) => test && isInside(test.call, statement)) ?? [])
        .shift();
    const previous = findStatement(ownTests.slice(0, index).reverse());
    if (previous) {
      return getEndOfLineComments(this.source, previous.end);
    }
    const next = findStatement(ownTests.slice(index + 1));
    return next ? getStartWithComments(this.source, next) : block.end - 1;
  }

  /** The values of the `Examples` of a scenario. */
  private getRows({ examples }: Scenario): ExampleRow[] {
    const rows = examples.flatMap(({ tableHeader, tableBody }) => {
      const columns = tableHeader?.cells.map((cell) => cell.value) ?? [];
      return tableBody.map((line) => line.cells.map((cell, i) => ({ column: columns[i], cell })));
    });
    rows.flat().forEach(({ cell }) => {
      if (
        isUnknownIdentifier(cell.value, this.source ?? '') &&
        !this.unknownIdentifiers.includes(cell.value)
      ) {
        this.unknownIdentifiers.push(cell.value);
      }
    });
    return rows;
  }

  /** The code of `test.each()` with the `Examples`. */
  private generateEach(functionName: string, rows: ExampleRow[]): string {
    const lines = rows.map((row) => {
      const properties = row.map(({ column, cell }) => {
        const key = isIdentifier(column) ? column : JSON.stringify(column);
        return `${key}: ${getCellExpression(cell, this.hasJsx)}`;
      });
      return `{${properties.join(', ')}}`;
    });
    return `${functionName}.each([\n  ${lines.join(',\n  ')}\n])`;
  }

  /** The parameters of a test with `Examples`. */
  private getColumns(rows: ExampleRow[]): { name: string; code: string }[] {
    return Array.from(new Set(rows.flat().map(({ column }) => column))).map((name) => {
      const variable = toVariableName(name);
      const key = isIdentifier(name) ? name : JSON.stringify(name);
      return { name, code: variable === name ? name : `${key}: ${variable}` };
    });
  }

  /** The title of the test of a scenario. */
  private getTitle(scenario: Scenario, withLink = true): string {
    return withLink ? addFeatureLink(scenario.name, this.featurePath, scenario.location.line) : scenario.name;
  }

  /** The code of a test for a scenario that has none. */
  private generateTest(scenario: Scenario, knownSteps: Step[], withLink = true): string {
    const rows = this.getRows(scenario);
    // The file may only import `it`.
    const isIt = !/\btest\s*[.(`]/.test(this.source) && /\bit\s*[.(`]/.test(this.source);
    const functionName = isIt ? 'it' : 'test';
    const each = rows.length > 0 ? this.generateEach(functionName, rows) : functionName;
    const columns = this.getColumns(rows).map(({ code }) => code);
    const parameters = columns.length > 0 ? `{ ${columns.join(', ')} }` : '';
    const body = this.generateBody(scenario, knownSteps);
    return `${each}(${JSON.stringify(this.getTitle(scenario, withLink))}, async (${parameters}) => {\n${body}\n});`;
  }

  /** The changes of an existing test for the steps and examples that it doesn't have. */
  private updateTest(
    { scenario: ownScenario, call }: OwnTest,
    scenario: Scenario,
    steps: Step[],
    knownSteps: Step[]
  ): ISourceEdit[] {
    const test = getFunction(call);
    const rows = this.getRows(scenario);
    const [title] = call.arguments;
    // Titles without the feature file, as in version 0.3, are the user's choice and stay as they are.
    const hasLink = !!title && ts.isStringLiteralLike(title) && hasFeatureLink(title.text);
    if (!test) {
      // `test.todo('title')` has no code yet. A reference to a function stays.
      return call.arguments.length === 1
        ? [
            {
              start: call.getStart(),
              end: call.end,
              text: this.generateTest(scenario, knownSteps, hasLink).replace(/;$/, '')
            }
          ]
        : [];
    }

    const edits: ISourceEdit[] = [];
    const newTitle = this.getTitle(scenario);
    if (hasLink && title.text !== newTitle && hasFeatureLink(newTitle)) {
      // The scenario moved to another line.
      edits.push({ start: title.getStart(), end: title.end, text: JSON.stringify(newTitle) });
    }
    let parameters: string | undefined;
    if (rows.length > 0 && !hasSameExamples(ownScenario as Partial<ExampleStep>, rows, this.hasJsx)) {
      const { expression } = call;
      const text = this.generateEach(getTestFunctionName(call), rows);
      edits.push({ start: expression.getStart(), end: expression.end, text });
      parameters = getParameters(test, this.getColumns(rows));
    }

    const ownSteps = steps.filter(
      (s) => isStep(s) && s.pos.start.pos >= test.body.pos && s.pos.start.pos < test.body.end
    );
    const body = this.generateBody(scenario, knownSteps, { scenario: ownScenario, test, steps: ownSteps });
    return [
      ...edits,
      ...editFunction(this.source, test, {
        parameters,
        body: body === undefined ? undefined : `{${body}\n}`
      })
    ];
  }

  /**
   * The code of the steps of a scenario.
   * @param own the test that exists already. Its steps that the feature file doesn't have stay in their place.
   * @returns the body, or nothing when the existing one needs no change.
   */
  private generateBody(scenario: Scenario, knownSteps: Step[]): string;
  private generateBody(
    scenario: Scenario,
    knownSteps: Step[],
    own: { scenario: Step; test: NonNullable<ReturnType<typeof getFunction>>; steps: Step[] }
  ): string | undefined;
  private generateBody(
    scenario: Scenario,
    knownSteps: Step[],
    own?: { scenario: Step; test: NonNullable<ReturnType<typeof getFunction>>; steps: Step[] }
  ): string | undefined {
    const ownBody = own?.test.body;
    const ownSteps = own?.steps.filter((s) => s.sourceCode) ?? [];
    const { leadingCode, stepCodes } =
      own && ownBody && ts.isBlock(ownBody)
        ? getOwnCode(this.source, ownBody, own.scenario, ownSteps)
        : { leadingCode: ownBody ? `await ${ownBody.getText()};` : '', stepCodes: [] };
    // It can have the comments of an earlier call.
    const ownLines = ownBody?.getText().split('\n') ?? [];

    const unusedSteps = new Set(ownSteps.keys());
    let lastKeyword: string | undefined;
    let isChanged = false;
    const parts = scenario.steps.flatMap(({ text, keyword: ownKeyword }): BodyPart[] => {
      const criteria = normalizeStepText(text);
      const isSame = (s: Step): boolean => normalizeStepText(s.value) === criteria;
      const keyword = ['And ', 'But ', '* '].includes(ownKeyword) ? (lastKeyword ?? 'Given ') : ownKeyword;
      lastKeyword = keyword;

      const ownIndex = Array.from(unusedSteps).find((i) => isSame(ownSteps[i]));
      if (ownIndex !== undefined) {
        unusedSteps.delete(ownIndex);
        const isPending = ownSteps[ownIndex].isPending;
        isChanged ||= !!isPending;
        return [{ code: [stepCodes[ownIndex], ...(isPending ? TODO : [])].join('\n'), ownIndex }];
      } else if (own?.steps.some(isSame)) {
        // The same step again, or an assertion without a step comment, which is a step for `jbgen doc`.
        return [];
      }

      const found = this.generateFoundStep(
        `${keyword}${text}`,
        knownSteps.find((s) => isSame(s) && (s.sourceCode?.statements?.length || !s.sourceCode?.comment)),
        ownLines
      );
      isChanged ||= found !== '';
      return [{ code: found ?? [`//@${keyword}${text}`, ...TODO].join('    \n') }];
    });

    const ownOrder = parts.flatMap(({ ownIndex }) => ownIndex ?? []);
    isChanged ||= ownOrder.some((ownIndex, i) => i > 0 && ownIndex < ownOrder[i - 1]);
    unusedSteps.forEach((ownIndex) => {
      if (TEMPLATE.test(stepCodes[ownIndex])) {
        isChanged = true;
        return;
      }
      // Behind the step that was before it. The first one stays the first.
      const previous = parts.findIndex((part) => ownIndex > 0 && part.ownIndex === ownIndex - 1);
      parts.splice(previous + 1, 0, { code: stepCodes[ownIndex], ownIndex });
    });

    if (own && !isChanged) {
      return undefined;
    }
    return [leadingCode, ...parts.map(({ code }) => code)].filter((code) => code !== '').join('\n');
  }

  /**
   * The comment with the code of a step in another scenario.
   * @param ownLines the lines of the test. The comment is empty when they have it already.
   */
  private generateFoundStep(step: string, source: Step | undefined, ownLines: string[]): string | undefined {
    if (!source) {
      return undefined;
    }
    const title = escapeComment(`FOUND: @${step}`);
    if (ownLines.some((line) => line.replace(/^[\s*]+/, '').trimEnd() === title)) {
      return '';
    }
    const { imports, exports, statements = [] } = source.sourceCode ?? {};
    const comment = [
      `*     FOUND: @${step}`,
      `*     FROM: (Scenario)${source.parent} - [Step]${source.key} ${source.value}`,
      `*     referenced: [${imports}]`,
      `*     declared: [${exports}]`,
      `* (remove this comments block with: /^\\s*?\\/\\*\\*\\n\\*\\s*?FOUND: @.+\\n(\\*.+\\n)+/g )`,
      statements.map((a) => a.getFullText()).join('')
    ].join('\n');
    return `/**\n${escapeComment(comment)}\n*/`;
  }

  /**
   * Import declarations for a Feature that the source code doesn't have yet.
   * The reused steps may depend on the imports of the source code. If there is none, use the default of Jest.
   */
  private getImports(): string {
    const sourceFile = ts.createSourceFile('imports.ts', this.source ?? '', ts.ScriptTarget.ESNext);
    const imports = sourceFile.statements.filter(ts.isImportDeclaration);
    if (imports.length === 0) {
      return `import { describe, test, expect } from '@jest/globals';`;
    }
    return imports.map((node) => node.getText(sourceFile)).join('\n');
  }
}
