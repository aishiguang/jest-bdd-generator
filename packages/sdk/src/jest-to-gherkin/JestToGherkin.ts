import ts from 'typescript';
import { ExampleStep, ExampleValue, Step } from '../types';
import { toSingleLine } from '../single-line';
import { getTitle, ISearchExpressionSchema, Transpile } from '../transpiler';
export type { ICallbackOnFunctionExpression, Transpile } from '../transpiler';
export * from '../types';
/** The value of a literal, or nothing for other expressions, such as an identifier or an array. */
function getLiteral(node: ts.Expression): ExampleValue | undefined {
  if (ts.isStringLiteralLike(node)) {
    return node.text;
  } else if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
    return node.kind === ts.SyntaxKind.TrueKeyword;
  } else if (node.kind === ts.SyntaxKind.NullKeyword) {
    return null;
  }
  const isNegative = ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken;
  const text = node.getText();
  const isNumber = ts.isNumericLiteral(node) || (isNegative && ts.isNumericLiteral(node.operand));
  return isNumber && /^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(text) ? Number(text) : undefined;
}

/** The names and values of one example. */
type Row = { name: string; value: ts.Expression }[];

/** Removes what does not change the value, such as `as const` and parentheses. */
function unwrap(node: ts.Expression): ts.Expression {
  return ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isNonNullExpression(node)
    ? unwrap(node.expression)
    : node;
}

/** The array of an expression: the array itself, or the `const` with this name that is the closest one around it. */
function getArray(node: ts.Expression): ts.ArrayLiteralExpression | undefined {
  const expression = unwrap(node);
  if (ts.isArrayLiteralExpression(expression)) {
    return expression;
  } else if (!ts.isIdentifier(expression)) {
    // The values of a function or a property are not known here.
    return undefined;
  }
  for (let scope: ts.Node = expression; scope; scope = scope.parent) {
    if (ts.isSourceFile(scope) || ts.isBlock(scope)) {
      const declaration = scope.statements
        .filter(ts.isVariableStatement)
        .flatMap(({ declarationList }) => [...declarationList.declarations])
        .find(({ name }) => ts.isIdentifier(name) && name.text === expression.text);
      if (declaration) {
        const isConst = (ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const) !== 0;
        const value = isConst && declaration.initializer ? unwrap(declaration.initializer) : undefined;
        return value && ts.isArrayLiteralExpression(value) ? value : undefined;
      }
    }
  }
  return undefined;
}

/** Reads the rows of `test.each([])`. Rows without names have the names of the parameters of the test. */
function getRows(node: ts.Expression, each: ts.CallExpression): Row[] {
  const test = ts.isCallExpression(each.parent) ? each.parent.arguments[1] : undefined;
  const parameters = test && ts.isFunctionLike(test) ? [...test.parameters] : [];
  return (getArray(node)?.elements ?? []).map((element) => {
    const row = unwrap(element);
    if (ts.isObjectLiteralExpression(row)) {
      return row.properties.flatMap((property) => {
        const isShorthand = ts.isShorthandPropertyAssignment(property);
        if (!isShorthand && !ts.isPropertyAssignment(property)) {
          return [];
        }
        const { name } = property;
        return {
          name: ts.isStringLiteral(name) ? name.text : name.getText(),
          value: isShorthand ? property.name : property.initializer
        };
      });
    }
    const values = ts.isArrayLiteralExpression(row) ? [...row.elements] : [row];
    return ts.isSpreadElement(row)
      ? []
      : values.flatMap((value, i) => {
          const name = parameters[i]?.name;
          return name && ts.isIdentifier(name) && !parameters[i].dotDotDotToken
            ? { name: name.text, value }
            : [];
        });
  });
}

/** Reads the rows of a template table, where the first line has the names. */
function getRowsOfTemplate({ template }: ts.TaggedTemplateExpression): Row[] {
  if (!ts.isTemplateExpression(template)) {
    return [];
  }
  const names = template.head.text
    .trim()
    .split('|')
    .map((name) => name.trim());
  const values = template.templateSpans.map(({ expression }) => expression);
  const rows: Row[] = [];
  for (let i = 0; i < values.length; i += names.length) {
    rows.push(values.slice(i, i + names.length).map((value, column) => ({ name: names[column], value })));
  }
  return rows;
}

/** Formats a value the way that the cells of `Examples` are read: as JSON or source code, with the escapes of Gherkin tables. */
function toTableCell(value: ExampleValue | undefined, isCode: boolean = false): string {
  // The rows of `test.each()` can have different properties.
  return (value === undefined ? '' : isCode ? String(value) : JSON.stringify(value)).replace(
    /[\\|]/g,
    '\\$&'
  );
}

/**
 * TypeScript compiler for transpiling tests in Jest.
 * After it transpile an input, the instance stores the extracted information.
 * this.steps: Step[] - the `Step` compiled from the source code.
 */
export class JestToGherkin extends Transpile {
  public fileName: string = '';
  constructor() {
    super();
    const searchTestFunction: ISearchExpressionSchema = {
      keyword: 'test',
      chain: [
        {
          keyword: 'each',
          onTemplate: (template) => this.addExamples(getRowsOfTemplate(template), template),
          arguments: [
            {
              callback: (nodeExamples, call) => this.addExamples(getRows(nodeExamples, call), call)
            }
          ]
        }
      ],
      arguments: [
        {
          callback: this.callbackOnStringArgumentFactory('Scenario')
        },
        {
          callback: this.callbackOnFnArgument,
          searchCallSchema: [
            {
              keyword: 'expect',
              arguments: [],
              onCall: (call, statement) => {
                this.output.push({
                  key: 'Then',
                  value: toSingleLine(statement),
                  pos: {
                    start: this.parsePosition(call.pos),
                    end: this.parsePosition(call.end)
                  }
                });
              }
            }
          ]
        }
      ]
    };
    const searchDescribeFunction: ISearchExpressionSchema = {
      keyword: 'describe',

      arguments: [
        {
          callback: this.callbackOnStringArgumentFactory('Feature')
        },
        {
          searchCallSchema: [
            {
              keyword: 'test',
              chain: searchTestFunction.chain,
              arguments: searchTestFunction.arguments
            },
            {
              keyword: 'it',
              chain: searchTestFunction.chain,
              arguments: searchTestFunction.arguments
            }
          ]
        }
      ]
    };
    searchDescribeFunction.arguments[1].searchCallSchema?.push(searchDescribeFunction);
    this.searchSchema = [searchDescribeFunction];
  }

  /** Adds the examples of `test.each()`. Rows without names have no header for the table. */
  private addExamples(rows: Row[], each: ts.Expression): void {
    const title = ts.isCallExpression(each.parent) ? each.parent.arguments[0] : undefined;
    if (!title || !rows.some((row) => row.length > 0)) {
      return;
    }
    const codeColumns: string[][] = [];
    const examples = rows.map((row) => {
      const ret: Record<string, ExampleValue> = {};
      const codeOfRow: string[] = [];
      codeColumns.push(codeOfRow);
      row.forEach(({ name, value }) => {
        const literal = getLiteral(value);
        if (literal === undefined) {
          ret[name] = toSingleLine(value);
          codeOfRow.push(name);
        } else {
          ret[name] = literal;
        }
      });
      return ret;
    });
    this.output.push({
      key: 'Examples',
      value: getTitle(title),
      examples,
      codeColumns,
      pos: {
        start: this.parsePosition(each.pos),
        end: this.parsePosition(each.end)
      }
    });
  }

  /**
   * Based on the Jest testing structure and comments, output Gherkin code.
   * @returns {string} Gherkin code in string.
   */
  outputCode(): ReturnType<Transpile['outputCode']> {
    // `test.each()` has its examples before the test, but Gherkin has them after the steps.
    const getSortPosition = (step: Step): number => {
      const scenario =
        step.key === 'Examples' &&
        this.output.find(
          (s) => s.key === 'Scenario' && s.value === step.value && s.pos.start.pos > step.pos.start.pos
        );
      return scenario ? scenario.pos.end.pos : step.pos.start.pos;
    };
    this.output = this.output
      .map((step) => ({ step, position: getSortPosition(step) }))
      .sort((a, b) => a.position - b.position)
      .map(({ step }) => step);

    const fileHeadJest: string[] = [];
    this.output.reduce(
      (prevstep, step, idx, steps) => {
        let displayKey = '',
          displayValue = '';
        switch (step.key) {
          case 'Feature':
            displayKey = '\nFeature: ';
            displayValue = step.value;
            break;
          case 'Scenario':
            displayKey = step.examples ? `\nScenario Outline: ` : `\nScenario: `;
            displayValue = step.value;
            break;
          case 'Given':
          case 'Then':
          case 'When':
            displayKey = `  ${prevstep?.key === step.key ? (step.conjunction ?? 'And') : step.key} `;
            displayValue = step.value;
            break;
          case 'Examples':
            const MIN_WITH = 8;
            const examples = (step as ExampleStep).examples;
            // `Array.from`, because a website may compile `[...value]` in a way that only works for arrays.
            const header = Array.from(new Set(examples.flatMap((row) => Object.keys(row))));
            const widthsCols = new Array(header.length);
            widthsCols.fill(MIN_WITH);
            const getColMaxWidth = (val: string, i: number): string => {
              widthsCols[i] = Math.max(widthsCols[i], val.length);
              widthsCols[i] = Math.ceil(widthsCols[i] / MIN_WITH) * MIN_WITH;
              return val;
            };
            const padding = (str: string, i: number): string => {
              const spacesEachSide = (widthsCols[i] - str.length) / 2;
              const paddingLefts = new Array(Math.ceil(spacesEachSide)).fill(' ').join('');
              const paddingRights = new Array(Math.floor(spacesEachSide)).fill(' ').join('');
              return `${paddingLefts}${str}${paddingRights}   `;
            };
            const table = [
              header.map((title, i) => getColMaxWidth(title, i)),
              ...examples.map((val, row) =>
                header.map((colname, i) =>
                  getColMaxWidth(toTableCell(val[colname], step.codeColumns?.[row]?.includes(colname)), i)
                )
              )
            ]
              .map((row) => `| ${row.map(padding).join('| ')}|`)
              .join('\n');
            displayKey = `Examples:\n`;
            displayValue = table;
            break;
          default:
        }
        fileHeadJest.push(`${displayKey}${displayValue}`);
        return step;
      },
      {} as Step | undefined
    );
    return `${fileHeadJest.join('\n')}`;
  }
}
