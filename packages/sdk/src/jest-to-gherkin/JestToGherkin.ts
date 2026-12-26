import ts from 'typescript';
import { ExampleStep, ExampleValue, Step } from '../types';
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
          arguments: [
            {
              callback: (nodeExamples, call, ctx) => {
                const title = ts.isCallExpression(call.parent) ? call.parent.arguments[0] : undefined;
                if (!title || !ts.isArrayLiteralExpression(nodeExamples)) {
                  // The values of a variable or a function are not known here.
                  return;
                }
                const codeColumns: string[][] = [];
                const examples = nodeExamples.elements.map((nodeObj) => {
                  const ret: Record<string, ExampleValue> = {};
                  const codeOfRow: string[] = [];
                  codeColumns.push(codeOfRow);
                  if (ts.isObjectLiteralExpression(nodeObj)) {
                    nodeObj.properties.forEach((nodeProp) => {
                      const isShorthand = ts.isShorthandPropertyAssignment(nodeProp);
                      if (!isShorthand && !ts.isPropertyAssignment(nodeProp)) {
                        return;
                      }
                      const { name } = nodeProp;
                      const keyName = ts.isStringLiteral(name) ? name.text : name.getText();
                      const valueNode = isShorthand ? nodeProp.name : nodeProp.initializer;
                      const literal = getLiteral(valueNode);
                      if (literal === undefined) {
                        // A row of the table is a single line.
                        ret[keyName] = valueNode.getText().replace(/\s*\n\s*/g, ' ');
                        codeOfRow.push(keyName);
                      } else {
                        ret[keyName] = literal;
                      }
                    });
                  }
                  return ret;
                });
                if (!examples.some((row) => Object.keys(row).length > 0)) {
                  // Rows without names, i.e. `test.each([[1, 2]])`, have no header for the table.
                  return;
                }
                this.output.push({
                  key: 'Examples',
                  value: getTitle(title),
                  examples,
                  codeColumns,
                  pos: {
                    start: this.parsePosition(call.pos),
                    end: this.parsePosition(call.end)
                  }
                });
              }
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
              arguments: [
                {
                  callback: (node, call, ctx) => {
                    this.output.push({
                      key: 'Then',
                      value: call.parent.getText(),
                      pos: {
                        start: this.parsePosition(call.pos),
                        end: this.parsePosition(call.end)
                      }
                    });
                    return node;
                  }
                }
              ]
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
            const header = [...new Set(examples.flatMap((row) => Object.keys(row)))];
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
