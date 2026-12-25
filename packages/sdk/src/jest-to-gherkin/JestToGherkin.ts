import ts from 'typescript';
import { ExampleStep, ExampleValue, Step } from '../types';
import { ISearchExpressionSchema, Transpile } from '../transpiler';
export type { ICallbackOnFunctionExpression, Transpile } from '../transpiler';
export * from '../types';
/** Formats a value the way that the cells of `Examples` are read: as JSON, with the escapes of Gherkin tables. */
function toTableCell(value: ExampleValue): string {
  return JSON.stringify(value).replace(/[\\|]/g, '\\$&');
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
                const examples = (nodeExamples as ts.ArrayLiteralExpression).elements.map((nodeObj) => {
                  const ret: Record<string, ExampleValue> = {};
                  if (ts.isObjectLiteralExpression(nodeObj)) {
                    nodeObj.properties.forEach((nodeProp) => {
                      if (ts.isPropertyAssignment(nodeProp)) {
                        const rawLiteral = nodeProp.initializer.getText();
                        let keyName = nodeProp.name.getText();
                        if (ts.isStringLiteral(nodeProp.name)) {
                          keyName = keyName.substring(1, keyName.length - 1);
                        }
                        if (ts.isNumericLiteral(nodeProp.initializer)) {
                          ret[keyName] = Number(rawLiteral);
                        } else if (ts.isPrefixUnaryExpression(nodeProp.initializer)) {
                          ret[keyName] = -Number(nodeProp.initializer.operand.getFullText());
                        } else if (ts.isStringLiteralLike(nodeProp.initializer)) {
                          ret[keyName] = nodeProp.initializer.text;
                        } else if (nodeProp.initializer.kind === ts.SyntaxKind.TrueKeyword) {
                          ret[keyName] = true;
                        } else if (nodeProp.initializer.kind === ts.SyntaxKind.FalseKeyword) {
                          ret[keyName] = false;
                        } else if (nodeProp.initializer.kind === ts.SyntaxKind.NullKeyword) {
                          ret[keyName] = null;
                        } else {
                          ret[keyName] = rawLiteral;
                        }
                      }
                    });
                  }
                  return ret;
                });
                this.output.push({
                  key: 'Examples',
                  value: ((call.parent as ts.CallExpression).arguments[0] as ts.StringLiteral).text,
                  examples,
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
            displayKey = `  ${prevstep?.key === step.key ? 'And' : step.key} `;
            displayValue = step.value;
            break;
          case 'Examples':
            const MIN_WITH = 8;
            const examples = (step as ExampleStep).examples;
            const header = Object.keys(examples[0]);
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
              ...examples.map((val) =>
                header.map((colname, i) => getColMaxWidth(toTableCell(val[colname]), i))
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
