import type { GherkinClassicTokenMatcher } from '@cucumber/gherkin';

/**
 * A divider line is the line of dashes under the header of `Examples`, as in a Markdown table: `| --- | :---: |`, or
 * `---|---` without the outer pipes. Gherkin does not have it, so its parser reads it as an example or as an error.
 */

type TokenMatcher = Pick<
  GherkinClassicTokenMatcher,
  | 'match_ExamplesLine'
  | 'match_TableRow'
  | 'match_Comment'
  | 'match_TagLine'
  | 'match_ScenarioLine'
  | 'match_RuleLine'
  | 'match_StepLine'
>;
type Token = Parameters<TokenMatcher['match_TableRow']>[0];

/** `Examples:` is read, and then its header with this number of columns. */
type TableStart = { columns?: number };

/**
 * Whether a line is a divider line for a header with this number of columns. Dashes without quotes are not JavaScript
 * or JSON, so a valid row is never one. Cells shorter than `---`, such as `-`, are reported as mistakes instead.
 */
export function isDividerLine(line: string, columns: number): boolean {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
  return cells.length === columns && cells.every((cell) => /^(?=.{3}):?-+:?$/.test(cell.trim()));
}

/**
 * Makes the Gherkin parser skip divider lines, the same way as comments. The other lines keep their positions.
 * @param matcher a token matcher, or the prototype of all of them.
 * @returns a function that undoes it.
 */
export function skipDividerLines(matcher: TokenMatcher): () => void {
  const originals = new Map<keyof TokenMatcher, PropertyDescriptor | undefined>();
  const tableStarts = new WeakMap<object, TableStart>();

  const override = (
    name: keyof TokenMatcher,
    getMatch: (original: (token: Token) => boolean, token: Token, self: object) => boolean
  ): void => {
    const original = matcher[name];
    originals.set(name, Object.getOwnPropertyDescriptor(matcher, name));
    matcher[name] = function (this: TokenMatcher, token: Token) {
      return getMatch((t) => original.call(this as GherkinClassicTokenMatcher, t), token, this);
    };
  };

  const isDivider = (token: Token, self: object): boolean => {
    const columns = tableStarts.get(self)?.columns;
    return columns !== undefined && !token.isEof && isDividerLine(token.line.trimmedLineText, columns);
  };

  override('match_ExamplesLine', (match, token, self) => {
    const isMatched = match(token);
    if (isMatched) {
      tableStarts.set(self, {});
    }
    return isMatched;
  });

  override('match_TableRow', (match, token, self) => {
    if (isDivider(token, self) || !match(token)) {
      return false;
    }
    const start = tableStarts.get(self);
    if (start && start.columns === undefined) {
      start.columns = token.matchedItems.length;
    } else {
      tableStarts.delete(self);
    }
    return true;
  });

  override('match_Comment', (match, token, self) => {
    if (!isDivider(token, self)) {
      return match(token);
    }
    tableStarts.delete(self);
    token.line = Object.create(token.line, { startsWith: { value: (prefix: string) => prefix === '#' } });
    return match(token);
  });

  // The table has ended without rows. The lines of dashes after it have another meaning.
  (['match_TagLine', 'match_ScenarioLine', 'match_RuleLine', 'match_StepLine'] as const).forEach((name) =>
    override(name, (match, token, self) => {
      const isMatched = match(token);
      if (isMatched) {
        tableStarts.delete(self);
      }
      return isMatched;
    })
  );

  return () => {
    originals.forEach((descriptor, name) => {
      if (descriptor) {
        Object.defineProperty(matcher, name, descriptor);
      } else {
        delete (matcher as Partial<TokenMatcher>)[name];
      }
    });
  };
}
