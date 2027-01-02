import * as ts from 'typescript';
import { getJsxText } from './jsx-code';

/** The tokens of a node, without comments. */
function getTokens(node: ts.Node): ts.Node[] {
  const children = node.getChildren().filter((child) => !ts.isJSDoc(child));
  return children.length > 0 ? children.flatMap(getTokens) : [node];
}

/** The ends of the statements that rely on a line break instead of a semicolon. */
function getEndsWithoutSemicolon(node: ts.Node): Set<number> {
  const ends = new Set<number>();
  const visit = (child: ts.Node): void => {
    if (
      (ts.isExpressionStatement(child) ||
        ts.isVariableStatement(child) ||
        ts.isReturnStatement(child) ||
        ts.isThrowStatement(child)) &&
      !child.getText().endsWith(';')
    ) {
      ends.add(child.end);
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return ends;
}

function getTokenText(token: ts.Node): string {
  if (ts.isJsxText(token)) {
    return getJsxText(token);
  }
  const text = token.getText();
  // Only template strings, and strings with a backslash at the end of the line, have line breaks.
  return text.replace(/\\\r?\n/g, '').replace(/\r?\n/g, '\\n');
}

/**
 * The source code of a node in one line, because a step and a cell of Gherkin can't have several. Code that already is
 * in one line is not changed. The comments between the lines are left out, as they would hide the code after them.
 */
export function toSingleLine(node: ts.Node): string {
  const source = node.getText();
  if (!/[\r\n]/.test(source)) {
    return source;
  }
  const { text } = node.getSourceFile();
  const endsWithoutSemicolon = getEndsWithoutSemicolon(node);
  // Some tokens are empty, such as the end of a list.
  const tokens = getTokens(node).filter((token) => ts.isJsxText(token) || token.getText() !== '');

  return tokens.reduce((line, token, i) => {
    const previous = tokens[i - 1] as ts.Node | undefined;
    if (!previous) {
      return getTokenText(token);
    }
    const tokenText = getTokenText(token);
    if (ts.isJsxText(token) || ts.isJsxText(previous)) {
      // A space would be a part of the text.
      return line + tokenText;
    }
    const space = text.substring(previous.end, token.getStart());
    if (!/[\r\n]/.test(space)) {
      return line + space + tokenText;
    }
    const start = endsWithoutSemicolon.has(previous.end) ? `${line};` : line;
    if (/^[)\]}]$/.test(tokenText)) {
      // The comma after the last item is only common when each item has its own line.
      const items = start.replace(/([^,[\s])\s*,$/, '$1');
      return `${items}${tokenText === '}' ? ' ' : ''}${tokenText}`;
    }
    const isAttached = /^(\.|\?\.|,|;)$/.test(tokenText) || /[([]$/.test(start);
    return `${start}${isAttached ? '' : ' '}${tokenText}`;
  }, '');
}
