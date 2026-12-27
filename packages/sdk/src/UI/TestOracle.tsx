import React, {
  ReactElement,
  TransitionEventHandler,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState
} from 'react';
import styled from 'styled-components';
import { convertValue, decodeTable, encodeTable, isSameValue, normalizeHash } from './table-link';
const THEME = ['#000', '#dfe', '#fe2c55', '#FFF', '#faffde', '#048'];
const LEFT_MOUSEKEY = 1;
const INCOMPLETE_LINK =
  'This link is not complete, so its table cannot be opened. Ask for the whole link again.';

const BACKGROUND_EDITOR = THEME[1];
// The fixed ids give a server and a browser the same class names. Otherwise the page has no styles at first.
const EditorWrap = styled('section').withConfig({ componentId: 'jbgen-oracle-EditorWrap' })`
  background: ${BACKGROUND_EDITOR};
  width: 50em;
`;
const Toolbox = styled('div').withConfig({ componentId: 'jbgen-oracle-Toolbox' })`
  display: flex;
  color: ${THEME[5]};
  button {
    background: ${THEME[1]};
    border: solid 1px ${THEME[5]};
    border-radius: 0.2em;
    margin-left: 0.5em;
    font-size: 18px;
    padding: 0.2em 0.7em;
  }
  div {
    display: inline-flex;
    flex-direction: column;
    justify-content: center;
    font-size: 12px;
    input {
      margin: 0;
    }
  }
`;
const ExpressionEditorWrap = styled('div').withConfig({ componentId: 'jbgen-oracle-ExpressionEditorWrap' })`
  > div {
    border-bottom: solid 1px ${THEME[3]};
    font-size: 12px;
    display: flex;
    width: 100%;
    flex-direction: row;
    line-height: 1.6em;
    > label {
      flex: 1 1 0;
      text-align: right;
      overflow: hidden;
    }
    > input[type='button'] {
      background: transparent;
    }
    > input,
    > textarea {
      text-indent: 0.2em;
    }
    > input,
    > select,
    > textarea {
      font-size: 12px;
      flex: 2 1 0;
      height: 2em;
      margin: 1px;
      padding: 0 0.8em;
      border: solid 1px ${THEME[5]};
      border-radius: 0.4em;
    }
    > textarea {
      min-height: 4em;
      padding: 0.4em 0.8em;
    }
    > input.empty,
    > select.empty,
    > textarea.empty {
      background: #ccc;
      color: ${THEME[5]};
    }
    > input::placeholder,
    > textarea::placeholder {
      color: ${THEME[5]};
    }
  }
`;

const PasteReceiver = styled('div').withConfig({ componentId: 'jbgen-oracle-PasteReceiver' })`
  padding: 5em 0;
  margin: 1em;
  text-align: center;
  align-items: stretch;
  border: dashed;
  background: rgba(255, 255, 255, 0.5);
  &:focus {
    background: #aa6;
  }
  em,
  i,
  b {
    float: left;
    padding: 0 1em;
  }
  i {
    text-decoration: line-through;
    color: #a88;
  }
  em {
    color: #888;
  }
`;
const Cell = styled('span').withConfig({ componentId: 'jbgen-oracle-Cell' })`
  text-align: right;
  background: ${THEME[3]};
  height: 1.5em;
`;
const RowHead = styled('label').withConfig({ componentId: 'jbgen-oracle-RowHead' })`
  transition: all 0.3s;
  display: inline-flex;
  min-height: 0.6em;
  cursor: pointer;
  justify-content: end;
  > * {
    flex: 1 1 10em;
    border: solid 1px transparent;
    transition: all 0.3s;
    height: 1.5em;
  }
`;
const Table = styled('article').withConfig({ componentId: 'jbgen-oracle-Table' })`
  font-size: 10px;
  width: 100%;
  position: relative;
  background: ${THEME[4]};
  display: flex;
  align-items: end;
  overflow: auto;

  > aside {
    overflow: visible;
    color: ${THEME[5]};
    display: table;
    > label {
      display: table-row;
      > a {
        display: table-cell;
        white-space: nowrap;
      }
    }
  }
  > section::-webkit-scrollbar {
    display: none;
  }
  > section {
    overflow: auto;
    -ms-overflow-style: none;
    scrollbar-width: none;
    > div {
      display: table;
      > div {
        color: ${THEME[5]};
        display: table-row;
        > span {
          transition: all 0.3s;
          border: solid 1px transparent;
          display: table-cell;
          height: 1.5em;
          min-width: 10em;
          white-space: nowrap;
          > label {
            display: flex;
            flex-direction: column;
            > * {
              flex: 0 1 1.5em;
            }
          }
        }
      }
    }
  }

  .highlight {
    background: ${THEME[1]};
    color: ${THEME[0]};
    span {
      background: ${THEME[1]};
    }
    .highlight {
      background: #ffa;
    }
  }
`;

export type IExpressionValue = string | number | boolean | Date;
export type IExpression = { [key: string]: IExpressionValue };
export type IExpressionNote = IExpression & { note?: string };

/** Reads the columns and rows from the link of the page. They are empty when it has none, or can't be read. */
export function restoreHash<T extends IExpression>(
  selections?: Partial<{
    [k in StringKeyOf<T>]: Array<NonNullable<T[k]> | EditorSelectionRelation<T>> | NonNullable<T[k]>;
  }>
): [{ expression: T }[], { expression: T }[], string] {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const table = decodeTable(hash, selections);
  return table && table !== 'incomplete'
    ? [table.cols as { expression: T }[], table.rows as { expression: T }[], normalizeHash(hash)]
    : [[], [], ''];
}
function _digit2(num: number): string {
  return (num + 100).toFixed().substring(1);
}
function showDate(date: Date): string {
  //2018-06-12T19:30
  const datetime = date instanceof Date ? date : convertStringyValue(new Date(), date)!;
  return `${datetime.getFullYear()}-${_digit2(datetime.getMonth() + 1)}-${_digit2(datetime.getDate())}T${_digit2(
    datetime.getHours()
  )}:${_digit2(datetime.getMinutes())}:${_digit2(datetime.getSeconds())}`;
}
function convertStringyValue<T extends IExpressionValue>(
  reference: T | T[] | EditorSelectionRelation<any>[],
  rawValue: T | undefined
): T | undefined {
  return convertValue(reference, rawValue) as T | undefined;
}

const LinkMessage = styled('p').withConfig({ componentId: 'jbgen-oracle-LinkMessage' })`
  padding: 1em;
  border: solid 1px ${THEME[2]};
  border-radius: 0.4em;
  background: #fff0f3;
  color: ${THEME[0]};
`;

function hasElement(result: React.ReactNode): boolean {
  return Array.isArray(result) ? result.some(hasElement) : React.isValidElement(result);
}

/** The text of an element as a cell of `Examples`, which is JavaScript: text needs quotes. */
function toCell(element: HTMLElement, format: 'gherkin' | 'xls'): string {
  // Unlike `textContent`, `innerText` separates the lines. Not all environments have it.
  const text = (element.innerText ?? element.textContent ?? '').replace(/\s+/g, ' ').trim();
  const cell = JSON.stringify(text);
  // Gherkin reads `\\` as a backslash and `\|` as a part of the cell.
  return format === 'gherkin' ? cell.replace(/[\\|]/g, '\\$&') : cell;
}

/** Changes the link of the page, without a new entry in the history for each change. */
function writeHash(hash: string): void {
  const [page] = window.location.href.split('#');
  try {
    window.history.replaceState(window.history.state, '', `${page}#${hash}`);
  } catch {
    // Browsers limit the number of these calls, and some frames don't allow them.
    window.location.hash = hash;
  }
}

function ExpressionInput<T extends IExpressionNote>({
  name,
  data,
  selections,
  focused,
  onPaste,
  onChange
}: {
  name: keyof T;
  data: Partial<T>;
  selections: T[typeof name] | Array<T[typeof name]>;
  focused: boolean;
  onPaste?: React.ClipboardEventHandler;
  onChange?: React.ChangeEventHandler;
}): ReactElement<any, any> {
  const [expression, setExpression] = useState<(typeof data)[typeof name] | undefined>();
  const reference = useRef<HTMLSelectElement & HTMLInputElement & HTMLTextAreaElement>(null);

  const changeHandler = useCallback(
    (evt: React.ChangeEvent) => {
      onChange?.(evt);
    },
    [name, data]
  );
  useEffect(() => {
    const val = data[name];
    if (val === '' || val === undefined) {
      setExpression('' as never);
    } else {
      setExpression((prev) => {
        // if (typeof selections !== 'number') {
        //   return convertStringyValue(selections, val);
        // }
        if (convertStringyValue(selections, prev) === val) {
          return prev;
        }
        return convertStringyValue(selections, val);
      });
    }
  }, [data, name, data[name]]);
  useEffect(() => {
    // `data` is another object when another row or column is opened.
    if (focused) {
      reference.current?.focus();
    }
  }, [focused, data]);
  const loser: React.FormEventHandler = (e): void => {
    if (!data) {
      return;
    }
    const target = e.target as HTMLSelectElement;
    if (target.value === '') {
      delete data[name];
      setExpression(undefined);
    } else {
      const value = Array.isArray(selections)
        ? selections[Number(target.value)]
        : convertStringyValue(selections, target.value as typeof selections); // 1.23e10
      data[name] = value;
      setExpression((value !== undefined ? target.value : '') as T[keyof T]);
    }
    changeHandler(e as React.ChangeEvent);
  };
  if (Array.isArray(selections)) {
    const isUnknown = data[name] !== undefined && !selections.some((s) => isSameValue(s, data[name]));
    return (
      <select
        ref={reference}
        name={name.toString()}
        value={isUnknown ? 'unknown' : selections.findIndex((s) => isSameValue(s, expression))}
        onInput={loser}
        onPaste={onPaste}
        className={data[name] === undefined ? 'empty' : ''}
      >
        <option value="">-none</option>
        {isUnknown ? (
          <option value="unknown" disabled>
            {`${data[name]} (not available)`}
          </option>
        ) : null}
        {selections.map((str, i) => (
          <option key={i} value={i}>
            {str?.toString()}
          </option>
        ))}
      </select>
    );
  } else if (name === 'note') {
    return (
      <textarea
        ref={reference}
        name={name.toString()}
        onInput={loser}
        value={expression?.toString() ?? ''}
        onPaste={onPaste}
        placeholder="-none"
        className={data[name] === undefined ? 'empty' : ''}
      />
    );
  } else if (selections instanceof Date) {
    return (
      <input
        type="datetime-local"
        ref={reference}
        name={name.toString()}
        autoFocus={focused}
        onChange={loser}
        value={expression ? showDate(expression as Date) : undefined}
        onPaste={onPaste}
        placeholder="-none"
        className={data[name] === undefined ? 'empty' : ''}
      />
    );
  } else {
    return (
      <input
        ref={reference}
        name={name.toString()}
        autoFocus={focused}
        onInput={loser}
        value={expression?.toString() ?? ''}
        onPaste={onPaste}
        placeholder="-none"
        className={data[name] === undefined ? 'empty' : ''}
      />
    );
  }
}

export type StringKeyOf<T> = string & Exclude<Exclude<keyof T, symbol>, number>;

export type EditorSelectionRelation<T extends IExpressionNote> = { value: T[StringKeyOf<T>] } & Partial<T>;

function ExpressionEditor<
  T extends IExpressionNote,
  K extends StringKeyOf<T> = StringKeyOf<T>,
  R extends EditorSelectionRelation<T> = EditorSelectionRelation<T>
>({
  colSetting,
  colHead,
  insertBefore,
  deleting,
  insertAfter,
  focused,
  onPaste,
  onChange
}: {
  colSetting: Partial<{
    [k in StringKeyOf<T>]: Array<T[k] | R> | NonNullable<T[k]>;
  }>;
  colHead: { expression: Partial<T> } | undefined;
  focused?: K;
  insertBefore: () => void;
  deleting: () => void;
  insertAfter: () => void;
  onPaste?: React.ClipboardEventHandler;
  onChange?: React.ChangeEventHandler;
}): ReactElement<any, any> {
  const [, refresh] = useReducer((val) => val + 1, 0);
  const keys: Array<K> = colSetting
    ? (Object.keys(colSetting).sort((a, b) => {
        return b === 'note' ? -1 : 1;
      }) as Array<K>)
    : [];
  const testConnection: React.ChangeEventHandler<HTMLSelectElement> = (e) => {
    return onChange?.(e);
  };
  return (
    <ExpressionEditorWrap onPaste={onPaste}>
      {colHead ? (
        <>
          <div>
            <input type="button" value="InsertBefore" onClick={insertBefore} />
            <input type="button" value="Delete" onClick={deleting} />
            <input type="button" value="InsertAfter" onClick={insertAfter} />
          </div>
          {...keys.map((key, i) => {
            const selections = colSetting[key]!;

            let selectionValues = selections as T[StringKeyOf<T>] | T[StringKeyOf<T>][];
            let testConnectionOnChange = testConnection;

            if (
              Array.isArray(selections) &&
              typeof selections[0] === 'object' &&
              !(selections[0] instanceof Date)
            ) {
              const relations = selections as R[];
              selectionValues = relations.map((relation) => {
                return relation.value;
              });
              testConnectionOnChange = (e) => {
                const val = e.target.value;
                const relation = relations[parseInt(val)];
                if (relation) {
                  Object.keys(relation).forEach((key) => {
                    if (key !== 'value') {
                      colHead.expression[key as K] = relation[key] as T[K];
                    }
                  });
                  refresh();
                }
                return onChange?.(e);
              };
            }

            return (
              <div key={i}>
                <label>{key}&nbsp;:&nbsp;</label>
                <ExpressionInput
                  selections={selectionValues as T[K]}
                  onChange={testConnectionOnChange}
                  name={key}
                  data={colHead.expression}
                  focused={focused === key}
                />
              </div>
            );
          })}
        </>
      ) : (
        <></>
      )}
    </ExpressionEditorWrap>
  );
}

function Head<T extends IExpression, K extends StringKeyOf<T> = StringKeyOf<T>>({
  colHead,
  onClick,
  isEditing,
  style,
  className,
  titles,
  getTrigger,
  targeted,
  children,
  onMouseMove
}: {
  colHead: { expression: Partial<T> };
  titles?: Array<K>;
  isEditing: boolean;
  onClick: (colHead?: { expression: Partial<T> }, keyName?: K) => void;
  getTrigger?: (forceUpdate: React.DispatchWithoutAction) => void;
  style?: React.CSSProperties;
  className?: string;
  targeted?: K;
  children?: ReactElement<any, any>;
  onMouseMove?: React.MouseEventHandler;
}): ReactElement<any, any> {
  const displayTitle = titles ?? (Object.keys(colHead.expression) as K[]);
  const backgroundDefault = isEditing ? BACKGROUND_EDITOR : '';
  const [background, setBackground] = useState<string[]>([]);
  const [, forceUpdate] = useReducer(
    (x) => {
      const currentTitles = titles ?? (Object.keys(colHead.expression) as K[]);
      const bg = currentTitles.map((exp, idx) => {
        if (x[idx] === colHead.expression[exp]) {
          return exp === targeted ? BACKGROUND_EDITOR : backgroundDefault;
        }
        return '#faa';
      });
      setBackground(bg);
      return currentTitles.map((exp) => colHead.expression[exp]);
    },
    displayTitle.map((exp) => colHead.expression[exp])
  );

  const transitionEndHandler: TransitionEventHandler = (e) => {
    const bg = displayTitle.map((exp) => (exp === targeted ? BACKGROUND_EDITOR : backgroundDefault));
    setBackground(bg);
  };
  getTrigger?.(forceUpdate);
  return (
    <RowHead
      style={{ background: backgroundDefault, ...style }}
      className={className}
      title={JSON.stringify(colHead.expression)}
      onMouseMove={onMouseMove}
    >
      {children}
      {(displayTitle.length === 0 ? [undefined] : displayTitle).map((exp, i) => {
        const value = exp ? colHead.expression[exp] : undefined;
        let display: string;
        if (value === undefined) {
          display = '-empty-';
        } else if (typeof value === 'number') {
          display = Object.is(value, -0) ? '-0' : String(value);
        } else {
          display = JSON.stringify(value);
        }
        return (
          <a
            key={i}
            onClick={() => onClick(colHead, exp)}
            onTransitionEnd={transitionEndHandler}
            style={{ background: background[i], color: exp === 'note' ? '#996' : 'inherit' }}
          >
            {display}
          </a>
        );
      })}
    </RowHead>
  );
}

export function TestOracle<
  T extends IExpression,
  E extends IExpressionNote = T & { note?: string },
  K extends StringKeyOf<E> = StringKeyOf<E>,
  S extends {
    [k in StringKeyOf<E>]: Array<NonNullable<E[k]> | EditorSelectionRelation<E>> | NonNullable<E[k]>;
  } = {
    [k in StringKeyOf<E>]: Array<NonNullable<E[k]> | EditorSelectionRelation<E>> | NonNullable<E[k]>;
  }
>({
  defaultCols,
  defaultRows,
  colSelections,
  execute,
  sort
}: {
  defaultCols: Partial<E>[];
  defaultRows: Partial<E>[];
  colSelections: Partial<S>;
  execute: (options: Partial<T>) => Promise<React.ReactNode>;
  sort?: (options: Partial<E> | undefined) => Promise<void | ((row: { expression: Partial<E> }) => number)>;
}): React.ReactElement<any, any> {
  const [cols, setCols] = useState<{ expression: Partial<E> }[]>([]);
  const [rows, setRows] = useState<{ expression: Partial<E> }[]>([]);
  const [sortCol, setSortCol] = useState<{ expression: Partial<E> }>();
  const [sortDirection, setSortDirection] = useState<-1 | 1>(1);
  const [editingHead, setEditingHead] = useState<{ expression: Partial<E> } | undefined>();
  let headToRefresh = editingHead;
  const [editingKey, setEditingKey] = useState<K | undefined>();
  const [result, setResult] = useState<React.ReactNode[][] | undefined>();
  const defaultSels = { note: '', ...colSelections };
  const [colSel, setColSel] = useState<Partial<typeof colSelections>>(defaultSels);
  const [commonColProperty, setCommonColProperty] = useState<{ expression: Partial<E> } | undefined>();
  const [pasteNote, setPasteNote] = useState<React.ReactNode>();
  const [highlightRow, setHighlightRow] = useState<number>();
  const [highlightCol, setHighlightCol] = useState<number>();
  const [selection, setSelection] = useState<[number, number][]>([]);
  const [selecting, setSelecting] = useState<boolean>(false);

  // The results that are being copied. React has to render elements before their text is known.
  const [copying, setCopying] = useState<{
    results: React.ReactNode[];
    onRender: (elements: HTMLElement[]) => void;
  }>();
  const copyingElement = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (copying) {
      copying.onRender(Array.from(copyingElement.current?.children ?? []) as HTMLElement[]);
      setCopying(undefined);
    }
  }, [copying]);

  const [format, setFormat] = useState<'gherkin' | 'xls'>('gherkin');

  const triggersRows = new Array(rows.length); //.fill(new Array(cols.length))
  const triggersCols = new Array(cols.length); //.fill(new Array(cols.length))

  const [linkMessage, setLinkMessage] = useState<string>();
  // The link that the page has read or written, to notice another one.
  const currentHash = useRef<string>();
  // The table that the page shows instead of the one of a damaged link, which stays until something is changed.
  const replacement = useRef<string>();
  const compressed = encodeTable(cols, rows, colSelections);

  /** Writes the table to the link. The values are changed in place, so the last rendered link can be an old one. */
  const updateLink = (): void => {
    const hash = encodeTable(cols, rows, colSelections);
    if (currentHash.current === undefined || hash === replacement.current) {
      return;
    }
    replacement.current = undefined;
    if (window.location.hash !== `#${hash}`) {
      writeHash(hash);
    }
    currentHash.current = hash;
  };

  /** @param current the table to keep when the link has none that can be read, or nothing for the default one. */
  const openLink = (current?: { cols: typeof cols; rows: typeof rows }): void => {
    const { hash } = window.location;
    const table = decodeTable(hash, colSelections);
    const isIncomplete = table === 'incomplete';
    const {
      cols: linkCols = [],
      rows: linkRows = [],
      unknownValues = []
    } = isIncomplete || !table ? {} : table;
    currentHash.current = normalizeHash(hash);
    if (current && (isIncomplete || !table)) {
      if (isIncomplete) {
        replacement.current = encodeTable(current.cols, current.rows, colSelections);
        setLinkMessage(`${INCOMPLETE_LINK} The page still has the table from before.`);
      }
      return;
    }

    const getHeads = (heads: typeof linkCols, defaults: Partial<E>[]): { expression: Partial<E> }[] =>
      heads.length > 0
        ? (heads as { expression: Partial<E> }[])
        : defaults.map((item) => ({ expression: { ...item } }));
    const newCols = getHeads(linkCols, defaultCols);
    const newRows = getHeads(linkRows, defaultRows);
    replacement.current = isIncomplete ? encodeTable(newCols, newRows, colSelections) : undefined;
    setCols(newCols);
    setRows(newRows);
    if (isIncomplete) {
      setLinkMessage(`${INCOMPLETE_LINK} This is the default table.`);
    } else {
      setLinkMessage(
        unknownValues.length > 0
          ? `The link has values that this page does not offer: ${unknownValues.join(', ')}.`
          : undefined
      );
    }
  };

  useEffect(() => {
    // The defaults can be new arrays each time that the page renders, which must not replace the table.
    if (cols.length === 0 || rows.length === 0) {
      openLink();
    }
  }, [defaultCols, defaultRows]);

  useEffect(() => {
    if (cols.length > 0 || rows.length > 0) {
      updateLink();
    }
  }, [compressed]);

  useEffect(() => {
    const hashHandler = (): void => {
      if (normalizeHash(window.location.hash) === currentHash.current) {
        return;
      }
      const isTable = typeof decodeTable(window.location.hash, colSelections) === 'object';
      openLink({ cols, rows });
      if (isTable) {
        setEditingHead(undefined);
        setCommonColProperty(undefined);
        setSelection([]);
        setResult(undefined);
      }
    };
    window.addEventListener('hashchange', hashHandler);
    return () => window.removeEventListener('hashchange', hashHandler);
  });

  const pasteHandler = (clip: React.ClipboardEvent): void => {
    const text = clip.clipboardData.getData('text/plain');
    if (!text) {
      return;
    }
    if (!editingKey) {
      return;
    }
    const values = text.split(/\r?\n/);
    const selection = colSel[editingKey] as E[K] | EditorSelectionRelation<E>[];
    // 0 and '' are the types of a column too.
    if (selection === undefined) {
      return;
    }

    const nodes: React.ReactNode[] = [];
    values.forEach((val, idx) => {
      nodes[idx] = <em>{val}</em>;
      if (idx >= rows.length) {
        rows.push({ expression: {} });
        // return;
      }
      nodes[idx] = <i>{val}</i>;
      // A lonely `-` is the start of a number only while typing.
      if (!val || val.trim() === '-') {
        return;
      }
      let parsed: IExpressionValue | undefined;
      if ((selection as EditorSelectionRelation<E>[])[0]?.value) {
        const found = (selection as EditorSelectionRelation<E>[]).find(
          (s) => s.value === convertStringyValue(s.value, val as E[K])
        );
        parsed = found?.value;
        if (found) {
          Object.keys(found).forEach((k) => {
            if (k !== 'value') {
              rows[idx].expression[k as K] = found[k] as E[K];
            }
          });
        }
      } else {
        parsed = convertStringyValue(selection, val as E[K]);
      }
      rows[idx].expression[editingKey] = parsed as E[K];
      triggersRows[idx]?.();
      if (parsed !== undefined) {
        nodes[idx] = <b>{JSON.stringify(parsed)}</b>;
      }
    });
    setRows(rows.slice(0, values.length));
    setPasteNote(<>{...nodes}</>);
  };
  const getEditingArray = (): [
    number,
    { expression: Partial<E> }[],
    React.Dispatch<{ expression: Partial<E> }[]>
  ] => {
    const idxRows = rows.findIndex((h) => h === editingHead);
    if (idxRows !== -1) {
      return [idxRows, rows, setRows];
    } else {
      const idxCols = cols.findIndex((h) => h === editingHead);
      if (idxCols !== -1) {
        return [idxCols, cols, setCols];
      }
    }
    throw new Error('not found');
  };

  const insertBefore = (): void => {
    const [idxRows, editingArray, update] = getEditingArray();
    editingArray.splice(idxRows, 0, { expression: {} });
    update([...editingArray]);
  };

  const deleting = (): void => {
    const [idxRows, editingArray, update] = getEditingArray();
    editingArray.splice(idxRows, 1);
    setEditingHead(undefined);
    update([...editingArray]);
  };

  const insertAfter = (): void => {
    const [idxRows, editingArray, update] = getEditingArray();
    editingArray.splice(idxRows + 1, 0, { expression: {} });
    update([...editingArray]);
  };

  const width = {};
  // const width = { width: `${cols.length * 10 + 10}em` };

  const executeAll = async (r = rows, c = cols): Promise<React.ReactNode[][]> => {
    return Promise.all(
      r.map(
        async (rowExp) =>
          await Promise.all(
            c.map(async (colExp) => {
              try {
                const options: T = Object.assign({}, rowExp.expression, colExp.expression) as unknown as T;
                return execute(options).catch((err) => <s title={err.toString()}>Error</s>);
              } catch (err: any) {
                return err.message ?? err?.toString() ?? err;
              }
            })
          )
      )
    );
  };

  const run = async (): Promise<void> => {
    const ret = await executeAll(rows, cols);
    setResult(ret);
  };

  const refreshHead = (): void => {
    if (headToRefresh) {
      const idxCols = cols.indexOf(headToRefresh);
      const idxRows = rows.indexOf(headToRefresh);
      triggersRows[idxRows]?.();
      triggersCols[idxCols]?.();
      if (idxRows === -1 && idxCols === -1) {
        triggersRows.forEach((r) => r?.());
      }
    }
  };

  const editHandler = (): void => {
    if (commonColProperty?.expression && editingHead === commonColProperty) {
      const keys = Object.keys(commonColProperty.expression);
      keys.forEach((k) => {
        const key = k as K;
        const val = commonColProperty.expression[key];
        rows.forEach((rowColumn, i) => {
          if (rowColumn.expression[key] !== val) {
            delete commonColProperty.expression[key];
            rowColumn.expression[key] = val as any;
          }
          triggersRows[i]?.();
        });
      });
    } else {
      refreshHead();
    }
    updateLink();
  };

  const selected = (row: number, col: number): number => {
    return selection.findIndex((s) => s[0] === row && s[1] === col);
  };
  const addToSelection = (row: number, col: number): void => {
    selection.push([row, col]);
  };
  const addSelectionRange = (row: number | undefined, col: number | undefined): void => {
    let [startRow, startCol] = selection[0] ?? [row ?? 0, col ?? 0];
    selection.splice(1, selection.length - 2);
    let endRow = row ?? rows.length - 1;
    let endCol = col ?? cols.length - 1;
    if (endRow < startRow) {
      endRow = startRow;
      startRow = row!;
    }
    if (endCol < startCol) {
      endCol = startCol;
      startCol = col!;
    }
    for (let r = startRow; r <= endRow; r++) {
      for (let c = startCol; c <= endCol; c++) {
        addToSelection(r, c);
      }
    }
  };
  const removeSelection = (row: number, col: number): void => {
    const idxOccurrence = selected(row, col);
    if (idxOccurrence !== -1) {
      selection.splice(idxOccurrence, 1);
    }
  };
  const mouseMoveHandler: React.MouseEventHandler = (e) => {
    if (highlightCol === undefined || highlightRow === undefined) {
      return;
    }
    if (selecting && e.buttons === LEFT_MOUSEKEY) {
      e.preventDefault();
      addSelectionRange(highlightRow, highlightCol);
      setSelection([...selection]);
    }
  };
  const mouseDownHandler: React.MouseEventHandler = (e) => {
    setSelection([[highlightRow!, highlightCol!]]);
    e.preventDefault();
    setSelecting(true);
  };
  const mouseUpHandler: React.MouseEventHandler = (e) => {
    setSelecting(false);
    setSelection([...selection]);
  };

  const headClickHandler = (data?: { expression: Partial<E> }, keyName?: K): void => {
    setColSel(defaultSels);
    setEditingKey(keyName ?? (Object.keys(colSelections) as K[])[0]);
    refreshHead();
    setEditingHead(data);
    headToRefresh = data;
    refreshHead();
  };

  const headHeadClickHandler = (title: K): void => {
    const selections = colSelections[title];
    const colSelection: typeof colSel = { [title]: selections } as typeof colSel;
    setColSel(colSelection);
    setEditingKey(title);
    setPasteNote(undefined);
    refreshHead();
    headToRefresh = { expression: {} };
    setEditingHead(headToRefresh);
    setCommonColProperty(headToRefresh);
    refreshHead();
  };

  const headSortClickHandler = async (data?: { expression: Partial<E> }): Promise<void> => {
    if (!sort) {
      return headClickHandler(data);
    }
    let dir: -1 | 1;
    if (sortCol === data) {
      dir = -sortDirection as 1 | -1;
    } else {
      dir = 1;
    }
    setSortDirection(dir);
    setSortCol(data);
    const sorter = await sort(data?.expression);
    if (!sorter) {
      return headClickHandler(data);
    }

    const sorted = rows.sort((a, b) => {
      return dir * (sorter(a) - sorter(b));
    });
    setRows(sorted.map((item) => ({ ...item })));
    setResult([]);
  };

  const arrRowExpression = (r: typeof rows): K[] =>
    r.reduce<Array<K>>((prev, { expression }) => {
      const keys = Object.keys(expression) as Array<K>;
      return prev.concat(keys).filter((dup, id, arr) => arr.indexOf(dup) === id);
    }, []);

  /** Replaces the elements in the results by the text that their cells show. */
  const replaceElements = async (results: React.ReactNode[][]): Promise<React.ReactNode[][]> => {
    const elements = results.flat().filter(hasElement);
    if (elements.length === 0) {
      return results;
    }
    const cells = await new Promise<string[]>((resolve) =>
      setCopying({
        results: elements,
        onRender: (rendered) => resolve(rendered.map((element) => toCell(element, format)))
      })
    );
    let index = 0;
    return results.map((row) => row.map((result) => (hasElement(result) ? cells[index++] : result)));
  };

  const clipboard = async (): Promise<void> => {
    const _rows: typeof rows = [];
    const _cols: typeof cols = [];

    if (selection.length) {
      selection.forEach(([r, c]) => {
        if (!_rows.includes(rows[r])) {
          _rows.push(rows[r]);
        }

        if (!_cols.includes(cols[c])) {
          _cols.push(cols[c]);
        }
      });
    } else {
      _rows.push(...rows);
      _cols.push(...cols);
    }
    const _results = await replaceElements(await executeAll(_rows, _cols));

    const expressions = arrRowExpression(_rows);
    const headArray = [...expressions, ..._cols.map((c, i) => Object.values(c.expression).join(';'))];
    const resultArray = _results.map((row, i) => [
      ...expressions.map((k) => _rows[i].expression[k] ?? ''),
      ...row
    ]);
    const resultTableFormat = [headArray, ...resultArray]
      .map((row) => row.join(format === 'gherkin' ? ' | ' : '\t'))
      .join('\n');
    await navigator.clipboard.writeText(resultTableFormat);
  };

  const highlight = (row: number, col: number): void => {
    setHighlightRow(row);
    setHighlightCol(col);
  };

  return (
    <>
      {linkMessage ? <LinkMessage role="alert">{linkMessage}</LinkMessage> : null}
      <Toolbox>
        <button type="button" onClick={run}>
          run
        </button>
        <button type="button" onClick={clipboard}>
          copy
        </button>
        <div>
          <label htmlFor="rbtGherkin" title='separator: "|"'>
            <input
              id="rbtGherkin"
              type="radio"
              value="Gherkin"
              name="format"
              checked={format === 'gherkin'}
              onChange={() => setFormat('gherkin')}
            />
            Gherkin
          </label>

          <label htmlFor="rbtXls" title='separator: "\t"'>
            <input
              id="rbtXls"
              type="radio"
              value="xls"
              name="format"
              checked={format === 'xls'}
              onChange={() => setFormat('xls')}
            />
            XLS
          </label>
        </div>
      </Toolbox>
      <Table onMouseUp={mouseUpHandler}>
        <aside>
          <RowHead style={{ width: '100%', textAlign: 'center' }}>
            {arrRowExpression(rows).map((title, i) => (
              <a
                key={i}
                onClick={() => headHeadClickHandler(title)}
                style={
                  Object.keys(colSel).length === 1 && editingKey === title
                    ? { background: BACKGROUND_EDITOR }
                    : {}
                }
              >
                {title.replace('formatOption', 'opt')}
              </a>
            ))}
          </RowHead>
          {rows.map((r, i) => (
            <Head
              key={i}
              className={highlightRow === i ? 'highlight' : ''}
              onMouseMove={() => highlight(i, -1)}
              titles={arrRowExpression(rows)}
              getTrigger={(refresh) => {
                triggersRows[i] = refresh;
              }}
              onClick={headClickHandler}
              colHead={r}
              isEditing={editingHead === r}
              targeted={editingHead === r || Object.keys(colSel).length === 1 ? editingKey : undefined}
            />
          ))}
        </aside>
        <section>
          <div onMouseLeave={mouseUpHandler}>
            <div
              style={width}
              onMouseDown={(e) => {
                setSelection([]);
                e.preventDefault();
              }}
            >
              {cols.map((col, j) => (
                <span key={j}>
                  <Head
                    colHead={col}
                    className={highlightCol === j ? 'highlight' : ''}
                    getTrigger={(refresh) => {
                      triggersCols[j] = refresh;
                    }}
                    onClick={headSortClickHandler}
                    onMouseMove={(e) => {
                      if (e.buttons === LEFT_MOUSEKEY) {
                        addSelectionRange(undefined, j);
                        setSelection([...selection]);
                        e.preventDefault();
                      }
                    }}
                    isEditing={editingHead === col}
                    style={{ textAlign: 'center' }}
                  >
                    <i>{sortCol === col ? (sortDirection === 1 ? '↓' : '↑') : undefined}</i>
                  </Head>
                </span>
              ))}
            </div>
            {rows.map((r, i) => (
              <div
                onMouseDown={mouseDownHandler}
                key={i}
                style={width}
                className={highlightRow === i ? 'highlight' : ''}
              >
                {cols.map((col, j) => (
                  <Cell
                    key={j}
                    style={
                      selected(i, j) !== -1
                        ? { borderColor: `${THEME[5]} ${THEME[2]} ${THEME[2]} ${THEME[5]}` }
                        : {}
                    }
                    onMouseMove={(e) => {
                      highlight(i, j);
                      return mouseMoveHandler(e);
                    }}
                    className={highlightCol === j ? 'highlight' : ''}
                  >
                    {result?.[i]?.[j] ?? '--'}
                  </Cell>
                ))}
              </div>
            ))}
          </div>
        </section>
      </Table>
      {copying ? (
        <div ref={copyingElement} aria-hidden="true" style={{ position: 'fixed', left: '-9999em' }}>
          {copying.results.map((result, i) => (
            <div key={i}>{result}</div>
          ))}
        </div>
      ) : null}
      <EditorWrap>
        <ExpressionEditor
          onPaste={pasteHandler}
          colSetting={colSel}
          colHead={editingHead}
          focused={editingKey}
          insertAfter={insertAfter}
          deleting={deleting}
          insertBefore={insertBefore}
          onChange={editHandler}
        />

        {commonColProperty && commonColProperty === editingHead ? (
          <PasteReceiver onPaste={pasteHandler}>
            <span>{pasteNote || 'paste multiple lines here'}</span>
          </PasteReceiver>
        ) : (
          <></>
        )}
      </EditorWrap>
    </>
  );
}
