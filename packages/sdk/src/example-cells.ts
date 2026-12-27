import * as ts from 'typescript';

/**
 * The cells of `Examples` are JavaScript or JSON: `"hello"` is a string, and `hello` is an identifier that the tests
 * have to define.
 */

/** The rule in one line, for the help and the messages of the commands. */
export const CELL_RULE =
  'The cells of Examples are JavaScript or JSON: "hello" is text, and hello is an identifier that the tests define.';

/**
 * The global variables of Node.js 20. `globalThis` can't be used instead, because the web UI runs in a browser, where
 * common words such as `name` and `status` are global variables too.
 */
const GLOBAL_VARIABLES = new Set(
  `
  AbortController AbortSignal AggregateError Array ArrayBuffer Atomics BigInt BigInt64Array
  BigUint64Array Blob Boolean BroadcastChannel Buffer ByteLengthQueuingStrategy CompressionStream
  CountQueuingStrategy Crypto CryptoKey CustomEvent DOMException DataView Date DecompressionStream
  Error EvalError Event EventTarget File FinalizationRegistry Float32Array Float64Array FormData
  Function Headers Infinity Int16Array Int32Array Int8Array Intl JSON Map Math MessageChannel
  MessageEvent MessagePort NaN Number Object Performance PerformanceEntry PerformanceMark
  PerformanceMeasure PerformanceObserver PerformanceObserverEntryList PerformanceResourceTiming
  Promise Proxy RangeError ReadableByteStreamController ReadableStream ReadableStreamBYOBReader
  ReadableStreamBYOBRequest ReadableStreamDefaultController ReadableStreamDefaultReader
  ReferenceError Reflect RegExp Request Response Set SharedArrayBuffer String SubtleCrypto Symbol
  SyntaxError TextDecoder TextDecoderStream TextEncoder TextEncoderStream TransformStream
  TransformStreamDefaultController TypeError URIError URL URLSearchParams Uint16Array Uint32Array
  Uint8Array Uint8ClampedArray WeakMap WeakRef WeakSet WebAssembly WritableStream
  WritableStreamDefaultController WritableStreamDefaultWriter atob btoa clearImmediate clearInterval
  clearTimeout console crypto decodeURI decodeURIComponent encodeURI encodeURIComponent escape eval
  fetch global globalThis isFinite isNaN parseFloat parseInt performance process queueMicrotask
  setImmediate setInterval setTimeout structuredClone undefined unescape
`
    .trim()
    .split(/\s+/)
);

/**
 * Whether a cell is an identifier that the tests don't have, which is probably text without its quotes.
 * @param testsSource source code of the tests, where the identifier can be defined or imported.
 */
export function isUnknownIdentifier(cell: string, testsSource: string): boolean {
  if (!/^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(cell) || ['true', 'false', 'null'].includes(cell)) {
    return false;
  }
  return !GLOBAL_VARIABLES.has(cell) && !testsSource.match(/[\p{ID_Continue}$]+/gu)?.includes(cell);
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Reads a cell as a JavaScript expression. An empty cell is `undefined`.
 * @returns the source code of the expression, or nothing when the cell is not a valid expression.
 */
export function toExpression(cell: string): string | undefined {
  if (cell.trim() === '') {
    return 'undefined';
  }
  // Numbers such as 007 are not allowed in modules, and TypeScript only reports them with type checking.
  if (/^-?0\d/.test(cell)) {
    return undefined;
  }
  const source = `(${cell})`;
  const { diagnostics } = ts.transpileModule(source, { reportDiagnostics: true });
  const [statement, ...others] = ts.createSourceFile(
    'cell.ts',
    source,
    ts.ScriptTarget.ESNext,
    true
  ).statements;
  if (diagnostics?.length || others.length > 0 || !statement || !ts.isExpressionStatement(statement)) {
    return undefined;
  }
  // The parentheses have to be the ones added above, unlike in `(a) + (b)`.
  const { expression } = statement;
  if (!ts.isParenthesizedExpression(expression) || expression.end !== source.length) {
    return undefined;
  }
  const isList =
    ts.isBinaryExpression(expression.expression) &&
    expression.expression.operatorToken.kind === ts.SyntaxKind.CommaToken;
  return isList ? undefined : cell;
}

/**
 * A pattern for the same expression with another format. The tests are formatted by Prettier, and the feature file is
 * not: `{"a":1}` is `{ a: 1 }` in the tests.
 */
export function getCodePattern(code: string): string {
  const scanner = ts.createScanner(ts.ScriptTarget.ESNext, true, undefined, code);
  const tokens: { kind: ts.SyntaxKind; text: string; value?: string }[] = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    const isString = kind === ts.SyntaxKind.StringLiteral && !scanner.isUnterminated();
    tokens.push({
      kind,
      text: scanner.getTokenText(),
      value: isString ? scanner.getTokenValue() : undefined
    });
  }

  const isClosing = (kind?: ts.SyntaxKind): boolean =>
    kind === ts.SyntaxKind.CloseBraceToken ||
    kind === ts.SyntaxKind.CloseBracketToken ||
    kind === ts.SyntaxKind.CloseParenToken;

  return tokens
    .filter(({ kind }, i) => !(kind === ts.SyntaxKind.CommaToken && isClosing(tokens[i + 1]?.kind)))
    .map(({ kind, text, value }, i, all) => {
      if (isClosing(kind)) {
        return `,?\\s*${escapeRegExp(text)}`;
      }
      const isKey = all[i + 1]?.kind === ts.SyntaxKind.ColonToken;
      const name = value ?? text;
      if (value === undefined && !(isKey && /^[\w$]+$/.test(name))) {
        return escapeRegExp(text);
      }
      const double = JSON.stringify(name);
      const single = `'${double.slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
      const forms = [text, double, single, ...(isKey && /^[\w$]+$/.test(name) ? [name] : [])];
      return `(?:${Array.from(new Set(forms)).map(escapeRegExp).join('|')})`;
    })
    .join('\\s*');
}
