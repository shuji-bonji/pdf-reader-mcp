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
 * 3. 要素 1 つでも収まらないとき（1 ページの本文が上限より長い、など）は、
 *    その 1 つを残し、いちばん長い文字列を上限に収まる長さで切る。
 * 4. 何をどれだけ切ったかを、応答の先頭の `truncation` に書く。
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
   * 読んだが応答に入れていないページ（`"3-5,9"` の形）。切った要素が
   * 読んだページごとの中身のときだけ書く。返した要素にも含まれるページは入れない。
   */
  omittedPages?: string;
  /**
   * 最初に切った配列を 1 要素まで減らしても収まらず、続けて切ったほかの配列
   * （多くは残した 1 要素の中の配列。入れ子の木など）。切った順に並べる。
   */
  nestedCuts?: ListCut[];
  /** 要素 1 つでも上限に収まらず、文字列を短くしたとき。 */
  cutStrings?: StringCut[];
  /** このツールで残りを取る手。取る手が無いときは、無いと書く。 */
  hint: string;
}

/** 切ったときの案内を組む。ツールごとに、そのツールで取れる手を書く。 */
export type TruncationHint = (t: Omit<ResponseTruncation, 'hint'>) => string;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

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
function serialize(value: unknown, indent = ''): string {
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

/** 値の中のすべての配列を、直列化した長さとともに集める（配列の要素の中も辿る）。 */
function findArrays(
  value: Json,
  path: string[],
  out: Array<{ path: string[]; size: number; length: number }>,
): void {
  if (Array.isArray(value)) {
    out.push({ path, size: serialize(value).length, length: value.length });
    value.forEach((v, i) => {
      findArrays(v, [...path, String(i)], out);
    });
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findArrays(v, [...path, k], out);
  }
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

function withTruncation(value: Json, truncation: ResponseTruncation): Json {
  // 先頭に置く。読み手が最初に「切った」と知るため。
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    // 射程（scope）を持つ応答では、読んだが返していないページを射程にも書く。
    // 射程が「読んだ」と言うページの文字が応答に無い、という食い違いを残さない。
    const scope = value.scope;
    if (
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
  },
): string {
  const { hint, pageKeyed = false, limit = CHARACTER_LIMIT } = options;
  // 上限に収まる応答は、これまでどおりの形（JSON.stringify の字下げ 2）のまま返す
  const whole = JSON.stringify(value, null, 2);
  if (whole.length <= limit) return whole;
  // 値だけの配列を 1 行に書けば収まるなら、何も切らずに返す（中身は同じ）
  const root = JSON.parse(whole) as Json;
  const compact = serialize(root);
  if (compact.length <= limit) return compact;

  const render = (v: Json, t: Omit<ResponseTruncation, 'hint'>): string =>
    serialize(withTruncation(v, { ...t, hint: hint(t) }));

  let current: Json = root;

  // 1. いちばん大きな配列を要素の境目で切る。1 要素まで減らしても収まらないときは、
  //    その 1 要素を残し、その中でいちばん大きな配列に移る（入れ子の木）。
  const lists: ListCut[] = [];
  let omittedPages: string | undefined;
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
    const arrays: Array<{ path: string[]; size: number; length: number }> = [];
    findArrays(current, [], arrays);
    const target = arrays.filter((a) => a.length > 1).sort((x, y) => y.size - x.size)[0];
    if (!target) break;
    const list = getAt(current, target.path) as Json[];
    const listPath = formatPath(target.path);
    const pagesFor = (n: number): string | undefined => {
      // ページを言うのは、いちばん外側で切った配列だけ。
      if (!pageKeyed || lists.length > 0) return omittedPages;
      const keptPages = new Set(list.slice(0, n).flatMap(pagesOf));
      const omitted = list
        .slice(n)
        .flatMap(pagesOf)
        .filter((p) => !keptPages.has(p));
      return omitted.length > 0 ? toPageRange(omitted) : undefined;
    };
    const describe = (n: number): Omit<ResponseTruncation, 'hint'> => {
      const pages = pagesFor(n);
      return {
        ...describeLists({ path: listPath, returned: n, total: list.length }),
        ...(pages ? { omittedPages: pages } : {}),
      };
    };
    const snapshot = current;
    const candidate = (n: number) => setAt(snapshot, target.path, list.slice(0, n));
    const n = largestFitting(
      1,
      list.length - 1,
      (k) => render(candidate(k), describe(k)).length <= limit,
    );
    if (n >= 1) return render(candidate(n), describe(n));
    omittedPages = pagesFor(1);
    current = candidate(1);
    lists.push({ path: listPath, returned: 1, total: list.length });
  }
  const base: Omit<ResponseTruncation, 'hint'> = {
    ...describeLists(),
    ...(omittedPages ? { omittedPages } : {}),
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
    const len = largestFitting(
      0,
      original.length - 1,
      (k) => render(candidate(k), describe(k)).length <= limit,
    );
    if (len >= 0) return render(candidate(len), describe(len));
    // この文字列を空にしても収まらない。空にして次の文字列へ
    current = candidate(0);
    if (prior) prior.returnedChars = 0;
    else cuts.push({ path: formatPath(longest.path), returnedChars: 0, totalChars });
  }

  // 3. それでも収まらない（キーの数が極端に多い、など）。中身を返さず、切ったことだけを書く
  return serialize({ truncation: { ...base, returned: 0, hint: hint({ ...base, returned: 0 }) } });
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
  return (t) =>
    t.omittedPages
      ? `Call ${tool} again with pages: "${t.omittedPages}" to read the pages not returned here.`
      : `The items not returned are on pages that items above are also on, so a narrower pages range may not reach them${narrowing ? `; ${narrowing}` : ''}.`;
}

/** `pages` の引数を持つツールの Markdown の注記。 */
export function pagesMarkdownHint(tool: string): string {
  return `Call ${tool} again with a narrower pages range. With response_format: "json" the response is cut at an element boundary and names the pages it did not return.`;
}

/** inspect_catalog。しおりの件数の引数と、1 行 1 項目の Markdown を案内する。 */
export const catalogHint: TruncationHint = (t) =>
  t.path === 'outlines.items'
    ? `The bookmark list was cut after ${t.returned} of ${t.total} items. inspect_catalog has no argument to start later in the list: pass max_outline_items: ${t.returned} for a response that is not cut, or response_format: "markdown", which lists one bookmark per line and fits more items.`
    : 'inspect_catalog has no argument that narrows this part of its output; the list above is complete up to the cut.';

export const CATALOG_MARKDOWN_HINT =
  'inspect_catalog has no argument to start later in the bookmark list; pass a smaller max_outline_items for a response that is not cut. With response_format: "json" the response is cut at an item boundary and states how many bookmarks it returned.';

/** locate_objects。渡すオブジェクト番号を減らす手を案内する。 */
export const locateObjectsHint: TruncationHint = (t) =>
  `Call locate_objects again with fewer object_numbers${t.returned !== undefined ? ` (${t.returned} of ${t.total} fitted)` : ''}.`;

export const LOCATE_OBJECTS_MARKDOWN_HINT =
  'Call locate_objects again with fewer object_numbers. With response_format: "json" the response is cut at an item boundary and states how many items it returned.';

/** 出力を絞る引数を持たないツール。取る手が無いことを書く。 */
export function noNarrowingHint(tool: string): TruncationHint {
  return () =>
    `${tool} has no argument that narrows its output, so the remaining items cannot be requested; the list above is complete up to the cut.`;
}

/** 出力を絞る引数を持たないツールの Markdown の注記。 */
export function noNarrowingMarkdownHint(tool: string): string {
  return `${tool} has no argument that narrows its output. With response_format: "json" the response is cut at an item boundary and states how many items it returned.`;
}
