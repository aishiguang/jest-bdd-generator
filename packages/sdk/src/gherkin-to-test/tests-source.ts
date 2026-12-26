import * as ts from 'typescript';
import { Step } from '../types';

/** Helpers to change the source code of tests in place, so that everything else in the file stays as it is. */

export interface ISourceEdit {
  start: number;
  end: number;
  text: string;
}

type TestFunction = ts.ArrowFunction | ts.FunctionExpression;

/** Applies the edits, which must not overlap. Edits at the same position keep their order. */
export function applyEdits(source: string, edits: ISourceEdit[]): string {
  let position = 0;
  const parts: string[] = [];
  [...edits]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .forEach(({ start, end, text }) => {
      parts.push(source.substring(position, start), text);
      position = end;
    });
  return [...parts, source.substring(position)].join('');
}

/** The call of `describe()` or `test()` that a step was read from. */
export function findCall(sourceFile: ts.SourceFile, { pos }: Step): ts.CallExpression | undefined {
  const position = pos.start.pos;
  let call: ts.CallExpression | undefined;
  const visit = (node: ts.Node): void => {
    if (node.pos > position || node.end < position) {
      return;
    }
    if (ts.isCallExpression(node) && node.arguments.some((a) => a.pos <= position && a.end > position)) {
      call = node;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return call;
}

/** The function of `describe()` or `test()`, when it is written in the call. */
export function getFunction(call: ts.CallExpression): TestFunction | undefined {
  return call.arguments.find(
    (node): node is TestFunction => ts.isArrowFunction(node) || ts.isFunctionExpression(node)
  );
}

export function getBlock(call: ts.CallExpression | undefined): ts.Block | undefined {
  const body = call && getFunction(call)?.body;
  return body && ts.isBlock(body) ? body : undefined;
}

export function isInside(node: ts.Node, { pos, end }: ts.Node): boolean {
  return node.pos >= pos && node.end <= end;
}

/** The end of the comments behind some code in the same line, such as `a(); // why`. */
export function getEndOfLineComments(source: string, end: number): number {
  return ts.getTrailingCommentRanges(source, end)?.pop()?.end ?? end;
}

/** The start of a statement with the comments above it. */
export function getStartWithComments(source: string, statement: ts.Statement): number {
  return ts.getLeadingCommentRanges(source, statement.getFullStart())?.[0]?.pos ?? statement.getStart();
}

/** The code of a statement with the comments above it and behind it. */
export function getStatementCode(source: string, statement: ts.Statement, isFirst: boolean): string {
  const fullStart = statement.getFullStart();
  const start = isFirst ? fullStart : getEndOfLineComments(source, fullStart);
  return source.substring(start, getEndOfLineComments(source, statement.end));
}

/** The function that defines a test without its examples: `test.skip` for `test.skip.each([])`. */
export function getTestFunctionName({ expression }: ts.CallExpression): string {
  const each = ts.isCallExpression(expression)
    ? expression.expression
    : ts.isTaggedTemplateExpression(expression)
      ? expression.tag
      : undefined;
  return each && ts.isPropertyAccessExpression(each) ? each.expression.getText() : expression.getText();
}

/** The outermost `describe()` around a test. */
export function getOuterDescribe(call: ts.CallExpression): ts.CallExpression | undefined {
  let describe: ts.CallExpression | undefined;
  for (let node: ts.Node = call.parent; node; node = node.parent) {
    if (ts.isCallExpression(node) && /^describe\b/.test(node.expression.getText())) {
      describe = node;
    }
  }
  return describe;
}

/** The columns that the parameters of a test don't have yet, or the parameters that need no change. */
export function getParameters(test: TestFunction, columns: { name: string; code: string }[]): string {
  const [parameter] = test.parameters;
  const all = `{ ${columns.map(({ code }) => code).join(', ')} }`;
  if (test.parameters.length !== 1) {
    return all;
  } else if (ts.isIdentifier(parameter.name)) {
    // `(row) => row.a` still works, and `(a) => a` is for examples that are no objects.
    const { text } = parameter.name;
    return columns.some(({ name }) => name === text) ? all : parameter.getText();
  } else if (!ts.isObjectBindingPattern(parameter.name)) {
    return all;
  }
  const { elements } = parameter.name;
  const names = elements.map(({ name, propertyName = name }) =>
    ts.isStringLiteral(propertyName) ? propertyName.text : propertyName.getText()
  );
  const hasRest = elements.some(({ dotDotDotToken }) => dotDotDotToken);
  const missing = hasRest ? [] : columns.filter(({ name }) => !names.includes(name));
  if (missing.length === 0) {
    return parameter.getText();
  }
  return `{ ${[...elements.map((element) => element.getText()), ...missing.map(({ code }) => code)].join(', ')} }`;
}

/** The edits of a function: other parameters, another body, or `async` for a body that needs it. */
export function editFunction(
  source: string,
  test: TestFunction,
  { parameters, body }: { parameters?: string; body?: string }
): ISourceEdit[] {
  const edits: ISourceEdit[] = [];
  const isAsync = test.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.AsyncKeyword);
  if (body !== undefined) {
    if (!isAsync) {
      edits.push({ start: test.getStart(), end: test.getStart(), text: 'async ' });
    }
    edits.push({ start: test.body.getStart(), end: test.body.end, text: body });
  }
  if (parameters !== undefined) {
    const { pos, end } = test.parameters;
    const hasParentheses = source[pos - 1] === '(';
    edits.push({ start: pos, end, text: hasParentheses ? parameters : ` (${parameters})` });
  }
  return edits;
}
