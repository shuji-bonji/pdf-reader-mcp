/**
 * 応答の長さの上限（CHARACTER_LIMIT）を、JSON を壊さずに守る（#69）。
 *
 * ## なぜ要るか
 *
 * 0.29.0 まで、12 ツールは JSON の応答も Markdown と同じく先頭から 25,000 文字で切り、
 * 末尾に Markdown の注記を足していた。切られた JSON は `JSON.parse` が失敗する。
 * JSON を頼む利用者は構造を読むために JSON を選んでいるので、切られた時点で何も読めない。
 *
 * ## この module がすること
 *
 * 1. 値をそのまま直列化して上限に収まれば、何もしない（応答は変わらない）。
 * 2. 収まらなければ、値の中でいちばん大きな配列（オブジェクトのキーを辿って届くもの）を、
 *    要素の境目で切る。残す要素の数は、上限に収まる最大の数にする。
 *    キーがすべて整数のオブジェクト（`inspect_annotations` の `byPage` のように、
 *    ページ番号をキーに持つもの）も配列と同じく扱い、キーの境目で切る（#79）。
 * 3. 要素 1 つでも収まらないとき（1 ページの本文が上限より長い、など）は、
 *    その 1 つを残し、いちばん長い文字列を上限に収まる長さで切る。
 * 4. それでも収まらなければ、根のオブジェクトの短い項目（数・文字列・真偽値・null・
 *    空の配列とオブジェクト）を残し、ほかの項目を外して名前を `droppedKeys` に書く（#79）。
 * 5. 何をどれだけ切ったかを、応答の先頭の `truncation` に書く。
 *    ページを持つ要素（`page` か `pages`）を切ったときは、返していないページを
 *    `omittedPages`（`pages` の引数にそのまま渡せる形）に書く。
 *
 * 🔴 `truncation` が無い応答は、切っていない。切ったのに書かない応答を作らない。
 */

import { CHARACTER_LIMIT } from '../constants.js';

/** 文字列を短くしたときの記録。 */
export interface StringCut {
  /** 切った文字列の位置（例: `pages[0].text`）。 */
  path: string;
  /** 返した文字数。 */
  returnedChars: number;
  /** 元の文字数。 */
  totalChars: number;
}

/** 配列を要素の境目で切ったときの記録。 */
export interface ListCut {
  path: string;
  returned: number;
  total: number;
}

/** 応答を上限に収めるために切ったことの記録。JSON の応答の先頭に置く。 */
export interface ResponseTruncation {
  truncated: true;
  /** 応答の上限（文字数）。 */
  limitChars: number;
  /** 要素の境目で切った配列の位置（例: `pages`・`outlines.items`）。配列を切っていなければ無い。 */
  path?: string;
  /** その配列のうち返した要素の数。 */
  returned?: number;
  /** その配列の元の要素の数。 */
  total?: number;
  /**
   * 返さなかった要素が持つページのすべて（`"3-5,9"` の形）。切った要素が読んだページごとの
   * 中身のときだけ書く。返した要素と返さなかった要素の両方があるページも入る
   * （SPEC-READER-RESPONSE-LIMIT-009。0.48.x までは入れず、そのページの残りを取りこぼした）。
   */
  omittedPages?: string;
  /**
   * `omittedPages` のうち、返した要素もあるページ。そのページを呼び直すと、返した要素が
   * もう一度返る。無ければ書かない。
   */
  partlyReturnedPages?: string;
  /**
   * 最初に切った配列を 1 要素まで減らしても収まらず、続けて切ったほかの配列
   * （多くは残した 1 要素の中の配列。入れ子の木など）。切った順に並べる。
   */
  nestedCuts?: ListCut[];
  /** 要素 1 つでも上限に収まらず、文字列を短くしたとき。 */
  cutStrings?: StringCut[];
  /**
   * 配列・キーが整数のオブジェクト・文字列を切っても収まらず、根のオブジェクトから
   * 外した項目の名前。短い項目（数・文字列・真偽値・null・空の配列とオブジェクト）は残す。
   */
  droppedKeys?: string[];
  /** このツールで残りを取る手。取る手が無いときは、無いと書く。 */
  hint: string;
}

/** 切ったときの案内を組む。ツールごとに、そのツールで取れる手を書く。 */
export type TruncationHint = (t: Omit<ResponseTruncation, 'hint'>, context?: CutContext) => string;

/** 案内を組むための、切った一覧についての事実。応答には書かない。 */
export interface CutContext {
  /** 切った一覧の要素が持つページの全体（その呼び出しで読んだページ）。昇順。 */
  listPages: number[];
}

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** 「1,2,3,5」を `pages` の引数の形（`"1-3,5"`）にする。 */
export function toPageRange(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = -1;
  let prev = -1;
  for (const p of sorted) {
    if (start === -1) {
      start = p;
    } else if (p !== prev + 1) {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = p;
    }
    prev = p;
  }
  if (start !== -1) parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(',');
}

/**
 * 字下げ 2 の JSON。ただし、値がすべて数・文字列・真偽値・null の配列は 1 行に書く。
 * `JSON.parse` した結果は `JSON.stringify(value, null, 2)` と同じで、ページ番号の列
 * （`pages: [1, 2, …, 3407]`）のように 1 要素 1 行だと上限の大半を使う配列が短くなる。
 */
export function serialize(value: unknown, indent = ''): string {
  if (value === null || typeof value !== 'object') {
    // undefined・関数は JSON.stringify と同じく、配列の中では null、オブジェクトでは省く（呼び出し側）
    return JSON.stringify(value) ?? 'null';
  }
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value.every((v) => v === null || typeof v !== 'object')) {
      return `[${value.map((v) => JSON.stringify(v) ?? 'null').join(', ')}]`;
    }
    return `[\n${value.map((v) => inner + serialize(v, inner)).join(',\n')}\n${indent}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => v !== undefined && typeof v !== 'function',
  );
  if (entries.length === 0) return '{}';
  return `{\n${entries
    .map(([k, v]) => `${inner}${JSON.stringify(k)}: ${serialize(v, inner)}`)
    .join(',\n')}\n${indent}}`;
}

/** 値（数・文字列・真偽値・null・undefined・関数）を `serialize` が書く長さ。 */
function scalarLength(value: unknown): number {
  return (JSON.stringify(value) ?? 'null').length;
}

/**
 * `serialize(value, ' '.repeat(indent)).length` と同じ数を、文字列を作らずに数える（#145）。
 *
 * `budget` を渡すと、数えている長さがそれを超えた時点で数えるのをやめ、`budget` より大きい数
 * （`Infinity`）を返す。上限に収まるかだけを知りたい呼び出しが、上限の何百倍もある値を
 * 最後まで辿らずに済む。
 */
export function serializedLength(value: unknown, indent = 0, budget = Infinity): number {
  if (value === null || typeof value !== 'object') return scalarLength(value);
  const inner = indent + 2;
  if (Array.isArray(value)) {
    if (value.length === 0) return 2;
    if (value.every((v) => v === null || typeof v !== 'object')) {
      // `[a, b, c]`
      let total = 2 + 2 * (value.length - 1);
      for (const v of value) {
        total += scalarLength(v);
        if (total > budget) return Infinity;
      }
      return total;
    }
    // `[\n` + 要素（字下げ付き）を `,\n` でつなぐ + `\n` + 字下げ + `]`
    let total = 2 + 2 * (value.length - 1) + 1 + indent + 1;
    for (const v of value) {
      total += inner + serializedLength(v, inner, budget);
      if (total > budget) return Infinity;
    }
    return total;
  }
  let count = 0;
  let total = 0;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined || typeof v === 'function') continue;
    count++;
    // 字下げ + `"key"` + `: ` + 値
    total += inner + JSON.stringify(k).length + 2 + serializedLength(v, inner, budget);
    if (total > budget) return Infinity;
  }
  if (count === 0) return 2;
  return total + 2 + 2 * (count - 1) + 1 + indent + 1;
}

/**
 * キーがすべて整数（`/^\d+$/`）で 2 つ以上のキーを持つオブジェクトか。
 *
 * `inspect_annotations` の `byPage` のように、ページ番号をキーに持つ表である。
 * 項目の名前が意味を持つオブジェクト（応答の根など）は切る対象にしない。切ると項目ごと消える。
 * JavaScript のオブジェクトは整数のキーを昇順に並べるので、前から残せば番号の若い順に残る。
 */
function isIntegerKeyed(value: Json): value is { [key: string]: Json } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 1 && keys.every((k) => /^\d+$/.test(k));
}

/** 切れる入れ物（配列と、キーがすべて整数のオブジェクト）。 */
export interface Cuttable {
  path: string[];
  size: number;
  length: number;
  keyed: boolean;
}

/** 字下げ 0 で書いたときの長さと、その中の改行の数。字下げ d での長さは `length + d * newlines`。 */
export interface Measure {
  length: number;
  newlines: number;
}

/**
 * 値の中の切れる入れ物を、直列化した長さとともに集める（要素の中も辿る）。
 * 配列と、キーがすべて整数のオブジェクト（#79）。
 *
 * 木を 1 回だけ歩き、子の長さから親の長さを出す（#145）。入れ物ごとに `serialize` を呼ぶと、
 * 入れ子の配列を祖先の数だけ繰り返し文字列にすることになる。`out` に入る順は行きがけ順
 * （親が子より先）で、大きさが同じ入れ物のうちどれを切るかはこの順で決まる。
 */
export function findCuttables(value: Json, path: string[], out: Cuttable[]): Measure {
  if (value === null || typeof value !== 'object') {
    return { length: scalarLength(value), newlines: 0 };
  }
  if (Array.isArray(value)) {
    const own: Cuttable = { path, size: 0, length: value.length, keyed: false };
    out.push(own);
    let inline = value.length > 0;
    let childLength = 0;
    let childNewlines = 0;
    value.forEach((v, i) => {
      if (v !== null && typeof v === 'object') inline = false;
      const m = findCuttables(v, [...path, String(i)], out);
      // 子は字下げ 2 で書かれる
      childLength += m.length + 2 * m.newlines;
      childNewlines += m.newlines;
    });
    const measure: Measure =
      value.length === 0
        ? { length: 2, newlines: 0 }
        : inline
          ? { length: 2 + childLength + 2 * (value.length - 1), newlines: 0 }
          : {
              // `[\n` + (`  ` + 子) を `,\n` でつなぐ + `\n]`
              length: 2 + 2 * value.length + childLength + 2 * (value.length - 1) + 2,
              newlines: value.length + 1 + childNewlines,
            };
    own.size = measure.length;
    return measure;
  }
  const entries = Object.entries(value);
  const own: Cuttable | undefined = isIntegerKeyed(value)
    ? { path, size: 0, length: entries.length, keyed: true }
    : undefined;
  if (own) out.push(own);
  let childLength = 0;
  let childNewlines = 0;
  for (const [k, v] of entries) {
    const m = findCuttables(v, [...path, k], out);
    // `  ` + `"key"` + `: ` + 子（字下げ 2）
    childLength += 2 + JSON.stringify(k).length + 2 + m.length + 2 * m.newlines;
    childNewlines += m.newlines;
  }
  const measure: Measure =
    entries.length === 0
      ? { length: 2, newlines: 0 }
      : {
          length: 2 + childLength + 2 * (entries.length - 1) + 2,
          newlines: entries.length + 1 + childNewlines,
        };
  if (own) own.size = measure.length;
  return measure;
}

function getAt(value: Json, path: string[]): Json {
  let cur: Json = value;
  for (const k of path) cur = (cur as { [key: string]: Json })[k];
  return cur;
}

/** path の位置だけを差し替えた浅い複製を返す（元の値は変えない）。 */
function setAt(value: Json, path: string[], replacement: Json): Json {
  if (path.length === 0) return replacement;
  const [head, ...rest] = path;
  if (Array.isArray(value)) {
    const copy = [...value];
    copy[Number(head)] = setAt(copy[Number(head)], rest, replacement);
    return copy;
  }
  const obj = value as { [key: string]: Json };
  return { ...obj, [head]: setAt(obj[head], rest, replacement) };
}

/** 要素が言っているページ番号（`page` か `pages`）。 */
function pagesOf(element: Json): number[] {
  if (element === null || typeof element !== 'object' || Array.isArray(element)) return [];
  const out: number[] = [];
  const page = element.page;
  if (typeof page === 'number') out.push(page);
  const pages = element.pages;
  if (Array.isArray(pages)) for (const p of pages) if (typeof p === 'number') out.push(p);
  return out;
}

/**
 * 深さ（`depth`）で木を平らに並べた一覧で、i 番目の要素が子を持つか（次の要素が深い）。
 * `depth` を持たない一覧では常に false。
 */
function isContainerAt(list: Json[], i: number): boolean {
  const depthOf = (v: Json): number | undefined =>
    v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.depth === 'number'
      ? v.depth
      : undefined;
  const here = depthOf(list[i]);
  const next = i + 1 < list.length ? depthOf(list[i + 1]) : undefined;
  return here !== undefined && next !== undefined && next > here;
}

/** すべての文字列の位置を、長い順に集める。 */
function findStrings(value: Json, path: string[], out: Array<{ path: string[]; length: number }>) {
  if (typeof value === 'string') {
    out.push({ path, length: value.length });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => {
      findStrings(v, [...path, String(i)], out);
    });
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findStrings(v, [...path, k], out);
  }
}

function formatPath(path: string[]): string {
  return path.map((k, i) => (/^\d+$/.test(k) ? `[${k}]` : i === 0 ? k : `.${k}`)).join('');
}

/** 上限に収まる最大の n（lo..hi）を二分探索で探す。収まるものが無ければ lo - 1。 */
function largestFitting(lo: number, hi: number, fits: (n: number) => boolean): number {
  let best = lo - 1;
  let a = lo;
  let b = hi;
  while (a <= b) {
    const mid = Math.floor((a + b) / 2);
    if (fits(mid)) {
      best = mid;
      a = mid + 1;
    } else {
      b = mid - 1;
    }
  }
  return best;
}

function withTruncation(value: Json, truncation: ResponseTruncation, scopePages = true): Json {
  // 先頭に置く。読み手が最初に「切った」と知るため。
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    // 射程（scope）を持つ応答では、読んだが返していないページを射程にも書く。
    // 射程が「読んだ」と言うページの文字が応答に無い、という食い違いを残さない。
    const scope = value.scope;
    if (
      scopePages &&
      truncation.omittedPages &&
      scope !== null &&
      typeof scope === 'object' &&
      !Array.isArray(scope)
    ) {
      return {
        truncation,
        ...value,
        scope: { ...scope, notReturnedPages: truncation.omittedPages },
      } as unknown as Json;
    }
    return { truncation, ...value } as unknown as Json;
  }
  return { truncation, value } as unknown as Json;
}

/** 値が、何も切らずに上限に収まるか（`formatJsonWithinLimit` が切らずに返すか）。 */
export function fitsWithinLimit(value: unknown, limit: number = CHARACTER_LIMIT): boolean {
  const whole = JSON.stringify(value, null, 2);
  if (whole.length <= limit) return true;
  return serializedLength(JSON.parse(whole) as Json, 0, limit) <= limit;
}

/**
 * 深さ（`depth`）で木を平らに並べた一覧の先頭 `count` 個のうち、子孫を持たない要素が持つページ。
 * 入れ物かどうかは、切る前の一覧で見る（切った後の最後の要素は、子を切られた入れ物でありうる）。
 */
export function leafPagesOfFirst(list: unknown[], count: number): Set<number> {
  const out = new Set<number>();
  const items = list as Json[];
  for (let i = 0; i < Math.min(count, items.length); i++) {
    if (!isContainerAt(items, i)) for (const p of pagesOf(items[i])) out.add(p);
  }
  return out;
}

/**
 * 値を JSON にし、上限を超えるなら要素の境目で切って `truncation` を書く。
 * 返す文字列は、どれだけ長い値でも `JSON.parse` できる。
 */
export function formatJsonWithinLimit(
  value: unknown,
  options: {
    hint: TruncationHint;
    /**
     * 切る配列の要素が、読んだページごとの中身（`page` か `pages` がそのページを読んだ
     * ことを言う）か。true のときだけ `omittedPages` を書く。しおりの `page` のように、
     * 行き先を言う `page` を持つ要素では false にする。
     */
    pageKeyed?: boolean;
    limit?: number;
    /**
     * 切った応答を書く前に、値を直す（切った記録に合わせて項目を書き換える）。
     * 収まるかの判定もこの関数を通した値で行うので、足した項目で上限を超えることはない。
     * `inspect_catalog` が `outlines.truncated` を切った記録に揃えるのに使う（SPEC-READER-INSPECT-CATALOG-004）。
     */
    adjust?: (value: Json, truncation: Omit<ResponseTruncation, 'hint'>) => Json;
    /**
     * 最初に切る一覧の位置（根の項目の名前）。その一覧が 2 要素以上あるときだけ効く。
     * 無ければ、いちばん大きな一覧から切る。`extract_structured_text` が、要素（`elements`）と
     * ページごとの観測（`extractability`）のどちらを切るかを決めるのに使う
     * （SPEC-READER-RESPONSE-LIMIT-007・008）。
     */
    first?: string;
    /**
     * 切った記録に合わせて、値と記録の両方を直す。`adjust` と違い、記録（`nestedCuts` など）も
     * 書き換えられる。収まるかの判定もこの関数を通した値で行う。
     */
    amend?: (
      value: Json,
      truncation: Omit<ResponseTruncation, 'hint'>,
    ) => { value: Json; truncation: Omit<ResponseTruncation, 'hint'> };
    /** `omittedPages` を `scope.notReturnedPages` にも書くか。既定は書く。 */
    scopePages?: (truncation: Omit<ResponseTruncation, 'hint'>) => boolean;
  },
): string {
  const {
    hint,
    pageKeyed = false,
    limit = CHARACTER_LIMIT,
    adjust,
    first,
    amend,
    scopePages,
  } = options;
  // 上限に収まる応答は、これまでどおりの形（JSON.stringify の字下げ 2）のまま返す
  const whole = JSON.stringify(value, null, 2);
  if (whole.length <= limit) return whole;
  // 値だけの配列を 1 行に書けば収まるなら、何も切らずに返す（中身は同じ）
  const root = JSON.parse(whole) as Json;
  if (serializedLength(root, 0, limit) <= limit) return serialize(root);

  let context: CutContext | undefined;
  const shaped = (v0: Json, t0: Omit<ResponseTruncation, 'hint'>): Json => {
    const { value: v, truncation: t } = amend ? amend(v0, t0) : { value: v0, truncation: t0 };
    return withTruncation(
      adjust ? adjust(v, t) : v,
      { ...t, hint: hint(t, context) },
      scopePages ? scopePages(t) : true,
    );
  };
  const render = (v: Json, t: Omit<ResponseTruncation, 'hint'>): string => serialize(shaped(v, t));
  // 収まるかだけを知りたいときは、文字列を作らずに数え、上限を超えたら数えるのをやめる（#145）
  const fits = (v: Json, t: Omit<ResponseTruncation, 'hint'>): boolean =>
    serializedLength(shaped(v, t), 0, limit) <= limit;

  let current: Json = root;

  // 1. いちばん大きな配列を要素の境目で切る。1 要素まで減らしても収まらないときは、
  //    その 1 要素を残し、その中でいちばん大きな配列に移る（入れ子の木）。
  const lists: ListCut[] = [];
  let omittedPages: { omittedPages?: string; partlyReturnedPages?: string } = {};
  const describeLists = (extra?: ListCut): Omit<ResponseTruncation, 'hint'> => {
    const all = extra ? [...lists, extra] : lists;
    if (all.length === 0) return { truncated: true, limitChars: limit };
    const [outer, ...nested] = all;
    return {
      truncated: true,
      limitChars: limit,
      path: outer.path,
      returned: outer.returned,
      total: outer.total,
      ...(nested.length > 0 ? { nestedCuts: nested } : {}),
    };
  };
  for (let round = 0; round < 64; round++) {
    const cuttables: Cuttable[] = [];
    findCuttables(current, [], cuttables);
    const candidates = cuttables.filter((a) => a.length > 1).sort((x, y) => y.size - x.size);
    const target =
      (round === 0 && first !== undefined
        ? candidates.find((a) => a.path.length === 1 && a.path[0] === first)
        : undefined) ?? candidates[0];
    if (!target) break;
    const container = getAt(current, target.path);
    // キーが整数のオブジェクトは、[キー, 値] の列として配列と同じに切る
    const entries: Array<[string, Json]> | undefined = target.keyed
      ? Object.entries(container as { [key: string]: Json })
      : undefined;
    const list: Json[] = entries ? entries.map(([, v]) => v) : (container as Json[]);
    const slice = (n: number): Json =>
      entries ? Object.fromEntries(entries.slice(0, n)) : list.slice(0, n);
    // 要素が言っているページ。キーが整数のオブジェクトでは、キーがページ番号である
    const pagesAt = (i: number): number[] => (entries ? [Number(entries[i][0])] : pagesOf(list[i]));
    const listPath = formatPath(target.path);
    // その呼び出しで読んだページ（案内が、同じ応答になる呼び直しを避けるのに使う）
    if (pageKeyed && lists.length === 0) {
      context = {
        listPages: [...new Set(list.flatMap((_, i) => pagesAt(i)))].sort((a, b) => a - b),
      };
    }
    const pagesFor = (n: number): { omittedPages?: string; partlyReturnedPages?: string } => {
      // ページを言うのは、いちばん外側で切った配列だけ。
      if (!pageKeyed || lists.length > 0) return omittedPages;
      // SPEC-READER-RESPONSE-LIMIT-009・005: 返さなかった要素が持つページは、返した要素もある
      // ページを含めてすべて書く。0.48.x までは返した要素のページを引いていて、ページの途中で
      // 切ると、そのページの残りの要素がどの応答にも現れなかった。
      // 返した側に数えるのは、子孫を持たない要素のページだけ（#85）。入れ物の `pages` は子孫の
      // ページを束ねたもので、入れ物を返しても、そのページの文字を返したことにならない
      const keptPages = new Set(
        list.slice(0, n).flatMap((_, i) => (entries || !isContainerAt(list, i) ? pagesAt(i) : [])),
      );
      const omitted = list.slice(n).flatMap((_, i) => pagesAt(n + i));
      if (omitted.length === 0) return {};
      const partly = omitted.filter((p) => keptPages.has(p));
      return {
        omittedPages: toPageRange(omitted),
        ...(partly.length > 0 ? { partlyReturnedPages: toPageRange(partly) } : {}),
      };
    };
    const describe = (n: number): Omit<ResponseTruncation, 'hint'> => ({
      ...describeLists({ path: listPath, returned: n, total: list.length }),
      ...pagesFor(n),
    });
    const snapshot = current;
    const candidate = (n: number) => setAt(snapshot, target.path, slice(n));
    const n = largestFitting(1, list.length - 1, (k) => fits(candidate(k), describe(k)));
    if (n >= 1) return render(candidate(n), describe(n));
    omittedPages = pagesFor(1);
    current = candidate(1);
    lists.push({ path: listPath, returned: 1, total: list.length });
  }
  const base: Omit<ResponseTruncation, 'hint'> = {
    ...describeLists(),
    ...omittedPages,
  };

  // 2. いちばん長い文字列から順に、上限に収まる長さで切る
  const cuts: StringCut[] = [];
  for (let round = 0; round < 64; round++) {
    const strings: Array<{ path: string[]; length: number }> = [];
    findStrings(current, [], strings);
    strings.sort((a, b) => b.length - a.length);
    const longest = strings.find((s) => s.length > 0);
    if (!longest) break;
    const original = getAt(current, longest.path) as string;
    const prior = cuts.find((c) => c.path === formatPath(longest.path));
    const totalChars = prior ? prior.totalChars : original.length;
    const describe = (len: number): Omit<ResponseTruncation, 'hint'> => ({
      ...base,
      cutStrings: [
        ...cuts.filter((c) => c !== prior),
        { path: formatPath(longest.path), returnedChars: len, totalChars },
      ],
    });
    const candidate = (len: number) => setAt(current, longest.path, original.slice(0, len));
    const len = largestFitting(0, original.length - 1, (k) => fits(candidate(k), describe(k)));
    if (len >= 0) return render(candidate(len), describe(len));
    // この文字列を空にしても収まらない。空にして次の文字列へ
    current = candidate(0);
    if (prior) prior.returnedChars = 0;
    else cuts.push({ path: formatPath(longest.path), returnedChars: 0, totalChars });
  }

  // 3. それでも収まらない（キーが整数でないオブジェクトのキーが極端に多い、など）。
  //    根の短い項目（数・文字列・真偽値・null・空の配列とオブジェクト）を残し、ほかを外す（#79）。
  //    1 字の `totalAnnotations` まで捨てて「切った」とだけ書く応答を作らない。
  const finalBase: Omit<ResponseTruncation, 'hint'> = {
    ...base,
    ...(cuts.length > 0 ? { cutStrings: cuts } : {}),
  };
  if (current !== null && typeof current === 'object' && !Array.isArray(current)) {
    const kept: { [key: string]: Json } = {};
    const droppedKeys: string[] = [];
    for (const [k, v] of Object.entries(current)) {
      if (isShort(v)) kept[k] = v;
      else droppedKeys.push(k);
    }
    const t = { ...finalBase, ...(droppedKeys.length > 0 ? { droppedKeys } : {}) };
    const out = render(kept, t);
    if (out.length <= limit) return out;
  }
  // 短い項目だけでも収まらない（キーの数が極端に多い根、など）。切ったことだけを書く
  return serialize({
    truncation: { ...finalBase, returned: 0, hint: hint({ ...finalBase, returned: 0 }) },
  });
}

/** 段 3 で残す短い項目: 数・文字列・真偽値・null・空の配列・空のオブジェクト。 */
function isShort(value: Json): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Array.isArray(value) ? value.length === 0 : Object.keys(value).length === 0;
}

/** Markdown を上限で切り、そのツールで取れる手を注記に書く。 */
export function truncateMarkdown(
  text: string,
  hint: string,
  limit: number = CHARACTER_LIMIT,
): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  return {
    text: `${text.slice(0, limit)}\n\n---\n⚠️ Response truncated at ${limit} characters. ${hint}`,
    truncated: true,
  };
}

// ── ツールごとの案内 ──────────────────────────────────────────

/** `pages` の引数を持つツール。返していないページをそのまま渡す手を案内する。 */
export function pagesHint(tool: string, narrowing?: string): TruncationHint {
  return (t, context) => {
    if (t.omittedPages) {
      // SPEC-READER-RESPONSE-LIMIT-006: 読んだページの全体が omittedPages と同じなら、
      // そのまま渡し直しても同じ応答になる。その手を案内しない
      const read = context?.listPages ?? [];
      if (read.length > 0 && toPageRange(read) === t.omittedPages) {
        if (read.length === 1) {
          return `Page ${read[0]} alone does not fit within the limit, so pages cannot reach the items not returned${narrowing ? `; ${narrowing}` : `; ${tool} has no other argument that narrows its output`}.`;
        }
        return `The response was cut inside page ${read[0]}, the first page read, so calling again with pages: "${t.omittedPages}" would return this response again. Call ${tool} with one page at a time instead, starting with pages: "${read[0]}"${narrowing ? `, or ${narrowing}` : ''}.`;
      }
      const again = t.partlyReturnedPages
        ? ` Items returned above that are on pages: "${t.partlyReturnedPages}" will be returned again.`
        : '';
      return `Call ${tool} again with pages: "${t.omittedPages}" to read the pages not returned here.${again}`;
    }
    // 要素を 1 つも返せなかったとき、「上の項目」は無い。狭い pages が取れる手である（#79）
    if (t.returned === 0 || t.droppedKeys) {
      return `The per-page content did not fit within the limit and was not returned. Call ${tool} again with a narrower pages range${narrowing ? `, or ${narrowing}` : ''}.`;
    }
    return `The items not returned are on pages that items above are also on, so a narrower pages range may not reach them${narrowing ? `; ${narrowing}` : ''}.`;
  };
}

/** `pages` の引数を持つツールの Markdown の注記。 */
export function pagesMarkdownHint(tool: string): string {
  return `Call ${tool} again with a narrower pages range. With responseFormat: "json" the response is cut at an element boundary and names the pages it did not return.`;
}

/**
 * inspect_catalog。続きを取る `outlineStart` と、しおりの件数の引数を案内する（#75）。
 * `start` は、この応答の `outlineStart`（`items[0]` の番号）。
 */
export function catalogHint(start: number): TruncationHint {
  return (t) =>
    t.path === 'outlines.items' && t.returned !== undefined
      ? `The bookmark list was cut after ${t.returned} of ${t.total} items. Pass outlineStart: ${start + t.returned} to continue from the next item, or maxOutlineItems: ${t.returned} for a response that is not cut.`
      : 'inspect_catalog has no argument that narrows this part of its output; the list above is complete up to the cut.';
}

export const CATALOG_MARKDOWN_HINT =
  'Pass outlineStart to begin later in the bookmark list, or a smaller maxOutlineItems for a response that is not cut. With responseFormat: "json" the response is cut at an item boundary and names the outlineStart that continues the list.';

/** locate_objects。渡すオブジェクト番号を減らす手を案内する。 */
export const locateObjectsHint: TruncationHint = (t) =>
  `Call locate_objects again with fewer objectNumbers${t.returned !== undefined ? ` (${t.returned} of ${t.total} fitted)` : ''}.`;

export const LOCATE_OBJECTS_MARKDOWN_HINT =
  'Call locate_objects again with fewer objectNumbers. With responseFormat: "json" the response is cut at an item boundary and states how many items it returned.';

/** 出力を絞る引数を持たないツール。取る手が無いことを書く。 */
export function noNarrowingHint(tool: string): TruncationHint {
  return () =>
    `${tool} has no argument that narrows its output, so the remaining items cannot be requested; the list above is complete up to the cut.`;
}

/** 出力を絞る引数を持たないツールの Markdown の注記。 */
export function noNarrowingMarkdownHint(tool: string): string {
  return `${tool} has no argument that narrows its output. With responseFormat: "json" the response is cut at an item boundary and states how many items it returned.`;
}
