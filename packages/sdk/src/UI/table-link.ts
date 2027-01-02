import * as pako from 'pako';

/** The table of the TestOracle page in the part of its link after the # sign, as compressed JSON. */

export type ILinkValue = string | number | boolean | Date;
export type ILinkHead = { expression: Record<string, unknown> };

export type ILinkTable = {
  cols: ILinkHead[];
  rows: ILinkHead[];
  /** The values that the page does not offer. The table still has them, because the link may have been reviewed. */
  unknownValues: string[];
};

/** The first byte of all the links, which other `#` parts do not have. */
const ZLIB_HEADER = 0x78;

/** Whether two values of a table are the same. Dates are compared by their time. */
export function isSameValue(a: unknown, b: unknown): boolean {
  return a instanceof Date && b instanceof Date
    ? a.getTime() === b.getTime()
    : a === b || (Number.isNaN(a) && Number.isNaN(b));
}

/** The values that can be chosen, when the setting of a column is a list. They can have related values. */
function getOptions(selection: unknown): unknown[] | undefined {
  return Array.isArray(selection)
    ? selection.map((item) =>
        typeof item === 'object' && item && !(item instanceof Date)
          ? (item as { value: unknown }).value
          : item
      )
    : undefined;
}

/**
 * Converts text or a value of JSON to the type of a reference value.
 * @returns nothing when it does not have this type.
 */
export function convertToType(reference: unknown, rawValue: unknown): unknown {
  if (typeof reference === 'number') {
    if (typeof rawValue !== 'string') {
      return rawValue;
    }
    // People can be in the middle of typing 1.5, 1e3 or -1.
    const value = Number(rawValue.match(/((\.)|(\de)|(^0[xb])|(^-))$/) ? `${rawValue}0` : rawValue);
    return isNaN(value) && rawValue.trim() !== 'NaN' ? undefined : value;
  }
  if (typeof reference === 'boolean') {
    return Boolean(rawValue);
  }
  if (reference instanceof Date) {
    return rawValue ? new Date(rawValue as string) : undefined;
  }
  return rawValue;
}

/** Converts a value to the type of its column. In a list, it is the option with this value. */
export function convertValue(selection: unknown, rawValue: unknown): unknown {
  const options = getOptions(selection);
  return options
    ? options.find((option) => isSameValue(option, convertToType(option, rawValue)))
    : convertToType(selection, rawValue);
}

function mapValues(
  heads: ILinkHead[],
  convert: (key: string, value: unknown, index: number) => unknown
): ILinkHead[] {
  return heads.map((head, index) => ({
    ...head,
    expression: Object.fromEntries(
      Object.entries(head.expression).map(([key, value]) => [key, convert(key, value, index)])
    )
  }));
}

export function encodeTable(
  cols: ILinkHead[],
  rows: ILinkHead[],
  selections: Record<string, unknown>
): string {
  const toJson = (key: string, value: unknown): unknown => {
    // JSON doesn't have these numbers.
    const isSpecial = typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0));
    const reference = getOptions(selections[key]) ?? [selections[key]];
    return isSpecial && reference.some((item) => typeof item === 'number')
      ? Object.is(value, -0)
        ? '-0'
        : String(value)
      : value;
  };
  const bytes = pako.deflate(JSON.stringify([mapValues(cols, toJson), mapValues(rows, toJson)]));
  // A large table has too many bytes for the arguments of one call.
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

/** Undoes what apps do with the characters of a link: `%2B` or a space for `+`, or a full stop behind it. */
export function normalizeHash(hash: string): string {
  let text = hash.replace(/^#/, '');
  for (let previous = ''; previous !== text && /%[0-9a-f]{2}/i.test(text); ) {
    previous = text;
    text = text.replace(/%(25|2B|2F|3D|20)/gi, (code) => decodeURIComponent(code));
  }
  return /^[\w+/ -]*={0,2}/.exec(text)![0].replace(/[ -]/g, '+').replace(/_/g, '/');
}

function isHead(head: unknown): head is ILinkHead {
  const expression = (head as ILinkHead | null)?.expression;
  return typeof expression === 'object' && expression !== null;
}

/**
 * Reads the table of a link.
 * @returns nothing when the hash is not a table, and 'incomplete' when it was one but is damaged.
 */
export function decodeTable(
  hash: string,
  selections: Record<string, unknown> = {}
): ILinkTable | 'incomplete' | undefined {
  const text = normalizeHash(hash);
  let bytes: Uint8Array;
  try {
    // A cut link can have any length, and `atob` needs groups of 4 characters.
    const characters = text.replace(/=+$/, '');
    bytes = Uint8Array.from(atob(characters.length % 4 === 1 ? characters.slice(0, -1) : characters), (c) =>
      c.charCodeAt(0)
    );
  } catch {
    return undefined;
  }
  if (bytes[0] !== ZLIB_HEADER) {
    return undefined;
  }

  let table: unknown;
  try {
    // The result is empty when the end is missing.
    table = JSON.parse(pako.inflate(bytes, { to: 'string' }) as string);
  } catch {
    return 'incomplete';
  }
  if (
    !Array.isArray(table) ||
    ![table[0], table[1]].every((list) => Array.isArray(list) && list.every(isHead))
  ) {
    return 'incomplete';
  }

  const unknownValues: string[] = [];
  const readHeads = (heads: ILinkHead[], name: string): ILinkHead[] =>
    mapValues(heads, (key, rawValue, index) => {
      const selection = selections[key];
      if (selection === undefined || rawValue === undefined || rawValue === null) {
        return rawValue ?? undefined;
      }
      const value = convertValue(selection, rawValue);
      if (value !== undefined || rawValue === '') {
        return value;
      }
      unknownValues.push(`${key} ${JSON.stringify(rawValue)} in ${name} ${index + 1}`);
      return convertToType(getOptions(selection)?.[0], rawValue) ?? rawValue;
    });
  return { cols: readHeads(table[0], 'column'), rows: readHeads(table[1], 'row'), unknownValues };
}
