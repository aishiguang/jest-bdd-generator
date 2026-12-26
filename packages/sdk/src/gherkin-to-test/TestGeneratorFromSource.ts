/* eslint-disable @typescript-eslint/no-unused-vars */
import * as ts from 'typescript';
import { AstBuilder, GherkinClassicTokenMatcher, Parser /*, compile */ } from '@cucumber/gherkin';
import { GherkinDocument, IdGenerator, TableCell /*, PickleStep */ } from '@cucumber/messages';
import { JestToGherkin } from '../jest-to-gherkin/JestToGherkin';
import { skipDividerLines } from '../divider-lines';
import { CELL_RULE, isUnknownIdentifier, toExpression } from '../example-cells';
import { normalizeStepText } from '../step-text';
import { Step } from '../types';

export * from '../types';

// Not `uuid()`: it needs `crypto.randomUUID`, which browsers only have on HTTPS pages.
const newId = IdGenerator.incrementing();
const builder = new AstBuilder(newId);
const matcher = new GherkinClassicTokenMatcher();
skipDividerLines(matcher);
const parser = new Parser(builder, matcher);

/** The source code of a cell of `Examples`. */
function getCellExpression({ value, location }: TableCell): string {
  const expression = toExpression(value);
  if (expression === undefined) {
    throw new Error(
      `(${location.line}:${location.column ?? 1}): the example ${value} is not valid. Write ${JSON.stringify(value)} if it is text. ` +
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

/** Whether a statement is a part of one of the others, such as the code in an `if` block. */
function isPartOf(statement: ts.Node, others: Set<ts.Node>): boolean {
  for (let node = statement.parent as ts.Node | undefined; node; node = node.parent as ts.Node | undefined) {
    if (others.has(node)) {
      return true;
    }
  }
  return false;
}

/**
 * The code of a test before its first step comment, or around it, such as `try { //@Given ...`. It is all the code when
 * the test has no step comments.
 */
function getLeadingStatements(steps: Step[], scenario: Step | undefined): ts.Statement[] {
  const firstStep = steps.find((s) => isStep(s) && s.sourceCode && s.parent === scenario?.value);
  return [...new Set(scenario?.sourceCode?.statements ?? [])].filter(
    (statement) => !firstStep || statement.getStart() < firstStep.pos.start.pos
  );
}

/** Adds the code of the next step. A comment at the end of a line, such as `a(); // why`, is at the start of that code. */
function joinCode(code: string, next: string): string {
  return /^[ \t]*\/\/(?!@)/.test(next) ? `${code}${next}` : `${code}\n${next}`;
}

function isStep({ key }: Step): boolean {
  return key === 'Given' || key === 'When' || key === 'Then';
}

/** Makes code safe to be placed inside of a block comment. */
function escapeComment(code: string): string {
  return code.replace(/\*\//g, '*\\/');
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
   * Read Gherkin source code and generate GherkinDocument object.
   * @param gherkinDoc string of Gherkin soucecode.
   * @returns GherkinDocument object.
   */
  compileGherkinFromSource(gherkinDoc: string): GherkinDocument {
    const gherkinDocument = parser.parse(gherkinDoc);
    return gherkinDocument;
    // return compile(gherkinDocument, 'uri.feature', newId);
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

    const hasScenario = (from: Step[], name?: string): boolean =>
      from.some((s) => s.key === 'Scenario' && s.value === name);
    const knownSteps = [...steps, ...stepsOfOtherFiles];
    const scenarios = plan.feature.children
      .flatMap((child) => child.rule?.children ?? [child])
      .filter((child) => child.scenario);
    const missingScenarios = scenarios.filter(
      ({ scenario }) => hasScenario(steps, scenario?.name) || !hasScenario(stepsOfOtherFiles, scenario?.name)
    );
    if (scenarios.length > 0 && missingScenarios.length === 0) {
      return '';
    }

    const statements = missingScenarios
      .map((p) => {
        let lastKeyword: string | undefined;
        const usedStatements = new Set<ts.Node>();
        const ownScenario = steps.find((s) => s.key === 'Scenario' && s.value === p.scenario?.name);
        const leadingStatements = getLeadingStatements(steps, ownScenario);
        leadingStatements.forEach((a) => usedStatements.add(a));
        const leadingCode = [
          ...leadingStatements.map((a) => a.getFullText()),
          ownScenario?.sourceCode?.comment ?? ''
        ].join('');

        const planSteps = (p.scenario?.steps ?? []).map((pStep) => {
          const criteria = normalizeStepText(pStep.text);
          const keyword = ['And ', 'But ', '* '].includes(pStep.keyword)
            ? (lastKeyword ?? 'Given ')
            : pStep.keyword;
          lastKeyword = keyword;
          const source = knownSteps.find(
            (s) => normalizeStepText(s.value) === criteria && s.parent === p.scenario?.name
          );
          if (!source?.sourceCode) {
            return { pStep, criteria, keyword, source };
          }
          const { statements: ownStatements = [], comment = '' } = source.sourceCode;
          const newStatements = ownStatements.filter((a) => !isPartOf(a, usedStatements));
          newStatements.forEach((a) => usedStatements.add(a));
          const code = [
            `${newStatements.map((a) => a.getFullText()).join('')}${comment}`,
            ...(source.isPending ? TODO : [])
          ].join('\n');
          return { pStep, criteria, keyword, source, code };
        });
        // The code that the test already has. It can have the comments of an earlier call.
        const ownCode = [leadingCode, ...planSteps.map(({ code }) => code ?? '')].join('\n');

        const sourceSteps = planSteps
          .flatMap(({ pStep, criteria, keyword, source, code }) => {
            if (code !== undefined) {
              return code;
            }
            const isInOwnCode =
              source &&
              [...usedStatements].some((a) => a.pos <= source.pos.start.pos && a.end >= source.pos.end.pos);
            if (isInOwnCode) {
              // An assertion without a step comment, which is a step in the feature files of `jbgen doc`.
              return [];
            }

            const sourceInOtherScenario = knownSteps.find(
              (s) =>
                normalizeStepText(s.value) === criteria &&
                (s.sourceCode?.statements?.length || !s.sourceCode?.comment)
            );
            if (sourceInOtherScenario) {
              const title = escapeComment(`FOUND: @${keyword}${pStep.text}`);
              if (ownCode.split('\n').some((line) => line.replace(/^[\s*]+/, '').trimEnd() === title)) {
                return [];
              }
              const comment = [
                `*     FOUND: @${keyword}${pStep.text}`,
                `*     FROM: (Scenario)${sourceInOtherScenario.parent} - [Step]${sourceInOtherScenario.key} ${sourceInOtherScenario.value}`,
                `*     referenced: [${sourceInOtherScenario.sourceCode?.imports}]`,
                `*     declared: [${sourceInOtherScenario.sourceCode?.exports}]`,
                `* (remove this comments block with: /^\\s*?\\/\\*\\*\\n\\*\\s*?FOUND: @.+\\n(\\*.+\\n)+/g )`,
                `${(sourceInOtherScenario.sourceCode?.statements?.map((a) => a.getFullText()) ?? []).join(
                  ''
                )}`
              ].join('\n');
              return `/**\n${escapeComment(comment)}\n*/`;
            }

            return [`//@${keyword}${pStep.text}`, ...TODO].join('    \n');
          })
          .reduce(joinCode, leadingCode);

        let fnTitle = 'test';
        let sourceParams: string[] = [];
        const rows = (p.scenario?.examples ?? []).flatMap(({ tableHeader, tableBody }) => {
          const columns = tableHeader?.cells.map((cell) => cell.value) ?? [];
          return tableBody.map((line) => line.cells.map((cell, i) => ({ column: columns[i], cell })));
        });
        if (rows.length > 0) {
          rows.flat().forEach(({ cell }) => {
            if (
              isUnknownIdentifier(cell.value, this.source ?? '') &&
              !this.unknownIdentifiers.includes(cell.value)
            ) {
              this.unknownIdentifiers.push(cell.value);
            }
          });
          const exp = rows
            .map((row) => {
              const lineExpression = row
                .map(({ column, cell }) => {
                  const key = isIdentifier(column) ? column : JSON.stringify(column);
                  return `${key}: ${getCellExpression(cell)}`;
                })
                .join(', ');
              return `{${lineExpression}}`;
            })
            .join(',\n  ');
          fnTitle = `test.each([\n  ${exp}\n])`;
          sourceParams = [...new Set(rows.flat().map(({ column }) => column))].map((column) => {
            const variable = toVariableName(column);
            if (variable === column) {
              return column;
            }
            return `${isIdentifier(column) ? column : JSON.stringify(column)}: ${variable}`;
          });
        }
        const fnParams = sourceParams.length > 0 ? `{ ${sourceParams} }` : '';
        return `${fnTitle}(${JSON.stringify(p.scenario?.name)}, async (${fnParams}) => {${sourceSteps}\n});`;
      })
      .join('\n');

    const feature = steps.find((s) => s.key === 'Feature' && s.value === plan.feature?.name);
    if (feature?.sourceCode?.statements?.length) {
      const contents = feature.sourceCode.statements;
      const head = this.source.substring(0, contents[0].getFullStart());
      const tail = this.source.substring(contents[contents.length - 1].end);

      return [head, statements, tail].join('\n');
    } else {
      return [
        this.getImports(),
        '',
        `describe(${JSON.stringify(plan.feature.name)}, () => {`,
        statements,
        '});'
      ].join('\n');
    }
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
