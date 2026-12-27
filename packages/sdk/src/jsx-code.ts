import * as ts from 'typescript';

/** The React elements in source code, such as `<b>one</b>`. They are only valid in a .test.tsx file. */

type JsxRoot = ts.JsxElement | ts.JsxSelfClosingElement | ts.JsxFragment;

/** A part of an expression: a React element, with the parentheses around it, or the code between two of them. */
export type CodePart = { code: string; jsx?: undefined } | { jsx: JsxRoot; code?: undefined };

function isJsxRoot(node: ts.Node): node is JsxRoot {
  return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);
}

function unwrap(node: ts.Node): ts.Node {
  return ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;
}

/**
 * Splits an expression into its React elements and the code between them.
 * @returns nothing when the expression has no element.
 */
export function splitJsx(code: string): CodePart[] | undefined {
  // Most code has no elements, and doesn't need to be parsed.
  if (!/<\/|\/>/.test(code)) {
    return undefined;
  }
  const source = `(${code})`;
  const { diagnostics } = ts.transpileModule(source, { fileName: 'code.tsx', reportDiagnostics: true });
  if (diagnostics?.length) {
    return undefined;
  }
  const parts: CodePart[] = [];
  const sourceFile = ts.createSourceFile('code.tsx', source, ts.ScriptTarget.ESNext, true);
  // The parentheses that were added above are left out.
  const [start, end] = [1, source.length - 1];
  let position = start;
  const visit = (node: ts.Node): void => {
    const content = unwrap(node);
    if (isJsxRoot(content)) {
      parts.push({ code: source.slice(position, Math.max(node.getStart(), start)) }, { jsx: content });
      position = Math.min(node.end, end);
    } else {
      ts.forEachChild(node, visit);
    }
  };
  visit(sourceFile);
  return parts.length > 0 ? [...parts, { code: source.slice(position, end) }] : undefined;
}

/** The text of an element as React shows it: line breaks, and the spaces around them, only separate words. */
export function getJsxText(node: ts.JsxText): string {
  const lines = node.getFullText().split(/\r?\n/);
  return lines
    .map((line, i) => {
      const text = i === 0 ? line : line.trimStart();
      return i === lines.length - 1 ? text : text.trimEnd();
    })
    .filter(Boolean)
    .join(' ');
}
