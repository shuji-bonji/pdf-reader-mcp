/**
 * `/ActualText` resolution for coordinate-order text extraction (#18).
 *
 * ISO 32000-2 §14.9.4:
 *
 * > The ActualText value **shall** be used as a **replacement, not a
 * > description**, for the content, providing text that is equivalent to what a
 * > person would see when viewing the content. The value of ActualText is a
 * > character substitution for the content enclosed by the structure element or
 * > marked-content sequence.
 *
 * A text-extracting tool that ignores it therefore returns text that is *not*
 * equivalent to what a person sees — which is what #15 documented and #18 fixes.
 *
 * Replacement text lives in two places, and this module resolves both:
 *
 *  1. **structure element** `/ActualText` (PDF 1.4) — found by walking
 *     `StructTreeRoot` and mapping the element's marked-content references
 *     (`/Pg` + `/MCID`) onto the MCIDs pdfjs reports;
 *  2. **marked-content sequence** `/ActualText` (PDF 1.5, a `Span` property
 *     list) — found by scanning the content stream, because pdfjs drops
 *     property lists (see `content-stream-service`). This one occurs in
 *     **untagged** documents too, so path 1 alone cannot reach it.
 *
 * ## How the two streams are aligned
 *
 * The scanner records `BMC` / `BDC` / `EMC` in content-stream order; pdfjs emits
 * one marker per such operator, in the same order. So the *n*-th begin marker
 * from pdfjs is the *n*-th begin event from the scan — no coordinate matching.
 * When the two disagree on how many there are, the alignment is unknown and
 * path 2 is abandoned for that page (path 1 is unaffected: it keys off MCIDs
 * pdfjs supplies itself). Returning raw glyphs is the old, documented
 * behaviour; attaching replacement text to the wrong glyphs would be new damage.
 */

import {
  asArray,
  asDict,
  asRef,
  get,
  nameOf,
  numberOf,
  refKey,
  resolved,
  textOf,
} from '@normativepdf/recover';
import {
  type CosDict,
  type CosObject,
  lookupNumberTree,
  type PdfDocument,
  readPageTree,
} from 'normativepdf';
import { ACTUAL_TEXT_PARENT_TREE_PAGE_LIMIT } from '../constants.js';
import { scanPageMarkedContent } from './content-stream-service.js';
import type { StructElement } from './struct-tree-walker.js';
import { collectContentRefs, walkStructTree } from './struct-tree-walker.js';

/** A pdfjs text item, reduced to what reading order and joining need. */
export interface PositionedText {
  str: string;
  /** `[a, b, c, d, e, f]` — `e`/`f` are the X/Y of the item's origin. */
  transform: number[];
  width: number;
  height: number;
  /**
   * Set when this item is `/ActualText` standing in for the glyphs it replaced.
   * `adjacentToPrevious` records that the sequence it came from directly
   * followed another one that also had `/ActualText`, which is the condition
   * §14.9.4's "no word break" requirement turns on — and which is no longer
   * recoverable once the items have been sorted into reading order.
   */
  replacement?: { adjacentToPrevious: boolean };
}

/** A pdfjs `getTextContent({ includeMarkedContent: true })` item. */
interface RawItem {
  type?: string;
  id?: string | null;
  tag?: string;
  str?: string;
  width?: number;
  height?: number;
  transform?: number[];
  hasEOL?: boolean;
}

/**
 * Map every MCID that a structure element with `/ActualText` owns to that text.
 *
 * The element's replacement covers everything it encloses, descendants
 * included, so the walk stops descending once it finds an `/ActualText`: an
 * inner one would be substituting for content the outer one has already
 * replaced. Keyed by pdfjs's marked-content id (`p7R_mc3`) so no page bookkeeping
 * is needed at lookup time.
 */
export async function buildStructActualTextMap(
  doc: PdfDocument,
  lockedOut: boolean,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const roots = await walkStructTree(doc, lockedOut);
  if (!roots) return map;

  const visit = (element: StructElement): void => {
    if (element.actualText !== null) {
      const refs = collectContentRefs(element);
      for (const ref of refs) {
        map.set(`p${ref.pageObjNum}R_mc${ref.mcid}`, element.actualText);
      }
      // Do not descend: the whole subtree is what this text replaces.
      return;
    }
    for (const child of element.children) visit(child);
  };
  for (const root of roots) visit(root);
  return map;
}

/**
 * How the structure-element `/ActualText` table was built (SPEC-READER-ACTUAL-TEXT-004).
 *
 * - `parentTree`: from the parent tree (§14.7.5.4), only for the pages asked for
 * - `fullWalk`: by walking the whole structure tree
 * - `none`: not built (no structure tree root, or a document whose key could not be derived)
 */
export type ActualTextMethod = 'parentTree' | 'fullWalk' | 'none';

/** Which condition of SPEC-READER-ACTUAL-TEXT-003 sent a `pages` call back to the full walk. */
export type ActualTextFallbackReason =
  | 'NO_PARENT_TREE'
  | 'PAGE_WITHOUT_STRUCT_PARENTS'
  | 'MCID_NOT_IN_PARENT_TREE'
  | 'PARENT_CHAIN_BROKEN'
  | 'RANGE_TOO_WIDE'
  | 'XOBJECT_WITHOUT_STRUCT_PARENTS';

export interface ActualTextScope {
  method: ActualTextMethod;
  /** Present only when `pages` was given and the table was still built by the full walk. */
  reason?: ActualTextFallbackReason;
}

/** The table, how it was built, and — for `parentTree` — every pdfjs id the parent tree answered for. */
export interface StructActualTextTable {
  map: Map<string, string>;
  scope: ActualTextScope;
  /**
   * pdfjs marked-content ids (`p7R_mc3`) whose parent the parent tree gave, whether or not
   * an `/ActualText` was found above it. `null` for `fullWalk` and `none`. A pdfjs id outside
   * this set is condition 3 of SPEC-READER-ACTUAL-TEXT-003, checked after extraction.
   */
  covered: Set<string> | null;
}

/** `P` を辿る段数の上限（構造木を降りる深さの上限と同じ。struct-tree-walker の MAX_STRUCT_DEPTH） */
const MAX_PARENT_CHAIN = 200;

class Fallback extends Error {
  constructor(readonly reason: ActualTextFallbackReason) {
    super(reason);
  }
}

function integerOf(value: CosObject | null | undefined): number | null {
  const n = numberOf(value ?? null);
  return n !== null && Number.isInteger(n) ? n : null;
}

/** 全体の走査で作る（今までの経路）。 */
async function fullWalk(
  doc: PdfDocument,
  reason?: ActualTextFallbackReason,
): Promise<StructActualTextTable> {
  return {
    map: await buildStructActualTextMap(doc, false),
    scope: reason ? { method: 'fullWalk', reason } : { method: 'fullWalk' },
    covered: null,
  };
}

/**
 * Build the structure-element `/ActualText` table (SPEC-READER-ACTUAL-TEXT-001〜004).
 *
 * With `pageNumbers` (the `pages` argument, 1-based), the table is built from the parent tree
 * for those pages only: each page's `/StructParents` gives an array indexed by MCID (§14.7.5.4),
 * whose entry is the content item's direct parent; `/P` (Table 355) is followed up to the
 * structure tree root, and the outermost `/ActualText` on the way is the replacement — the same
 * one the full walk finds, because the full walk stops descending at the first `/ActualText`.
 * Whenever the parent tree could give a different answer from the full walk, the full walk is
 * used instead and `scope.reason` says why.
 */
export async function buildStructActualTextTable(
  doc: PdfDocument,
  lockedOut: boolean,
  pageNumbers: number[] | undefined,
): Promise<StructActualTextTable> {
  const none: StructActualTextTable = { map: new Map(), scope: { method: 'none' }, covered: null };
  // 鍵が導けない文書では /ActualText の文字列を 1 つも読めない（§7.6.2）
  if (lockedOut) return none;
  const catalog = asDict(await doc.getCatalog().catch(() => null));
  const rootRaw = get(catalog, 'StructTreeRoot');
  const root = asDict(await resolved(doc, rootRaw).catch(() => null));
  if (!root) return none;

  if (pageNumbers === undefined) return fullWalk(doc);
  if (pageNumbers.length > ACTUAL_TEXT_PARENT_TREE_PAGE_LIMIT)
    return fullWalk(doc, 'RANGE_TOO_WIDE');

  try {
    return await fromParentTree(doc, rootRaw, root, pageNumbers);
  } catch (error) {
    if (error instanceof Fallback) return fullWalk(doc, error.reason);
    return fullWalk(doc, 'NO_PARENT_TREE');
  }
}

async function fromParentTree(
  doc: PdfDocument,
  rootRaw: CosObject | undefined,
  root: CosDict,
  pageNumbers: number[],
): Promise<StructActualTextTable> {
  const parentTree = get(root, 'ParentTree');
  if (parentTree === undefined) throw new Fallback('NO_PARENT_TREE');
  const rootRef = asRef(rootRaw ?? null);

  const tree = await readPageTree(doc);
  const map = new Map<string, string>();
  const covered = new Set<string>();
  /** 親ツリーの鍵 → MCID を添え字とする配列 */
  const arrays = new Map<number, readonly CosObject[]>();
  /** 構造要素の参照 → その要素から根までで最も外側の /ActualText（無ければ null） */
  const outermost = new Map<string, string | null>();

  const arrayOf = async (key: number): Promise<readonly CosObject[]> => {
    const known = arrays.get(key);
    if (known) return known;
    const lookup = await lookupNumberTree(doc, parentTree, key);
    if (!lookup.found) throw new Fallback('MCID_NOT_IN_PARENT_TREE');
    const array = asArray(await resolved(doc, lookup.value));
    if (!array) throw new Fallback('MCID_NOT_IN_PARENT_TREE');
    arrays.set(key, array.items);
    return array.items;
  };

  /** 直接の親から P を辿り、最も外側の /ActualText を返す。根に着かなければ PARENT_CHAIN_BROKEN */
  const replacementAbove = async (parent: CosObject): Promise<string | null> => {
    const startRef = asRef(parent);
    if (!startRef) throw new Fallback('PARENT_CHAIN_BROKEN');
    const startKey = refKey(startRef);
    if (outermost.has(startKey)) return outermost.get(startKey) ?? null;

    const visited = new Set<string>();
    let found: string | null = null;
    let current: CosObject | undefined = parent;
    for (let step = 0; ; step++) {
      if (step > MAX_PARENT_CHAIN) throw new Fallback('PARENT_CHAIN_BROKEN');
      const ref = asRef(current ?? null);
      if (!ref) throw new Fallback('PARENT_CHAIN_BROKEN');
      const key = refKey(ref);
      if (rootRef && key === refKey(rootRef)) break;
      if (outermost.has(key)) {
        // ここから上は辿ってある。上に /ActualText があればそれが最も外側
        const above = outermost.get(key) ?? null;
        if (above !== null) found = above;
        break;
      }
      if (visited.has(key)) throw new Fallback('PARENT_CHAIN_BROKEN');
      visited.add(key);
      const dict = asDict(await resolved(doc, current));
      if (!dict) throw new Fallback('PARENT_CHAIN_BROKEN');
      if (nameOf(get(dict, 'Type')) === 'StructTreeRoot') break;
      const actual = textOf(await resolved(doc, get(dict, 'ActualText')));
      if (actual !== null) found = actual;
      current = get(dict, 'P');
      if (current === undefined) throw new Fallback('PARENT_CHAIN_BROKEN');
    }
    // 辿った途中の要素の「そこから上で最も外側」は、出発点のものと同じとは限らない
    // （出発点に近い要素の /ActualText は上の要素には及ばない）ので、出発点だけを憶える
    outermost.set(startKey, found);
    return found;
  };

  const wanted = new Set(pageNumbers);
  for (const page of tree.pages) {
    const pageNumber = page.index + 1;
    if (!wanted.has(pageNumber)) continue;
    const events = (await scanPageMarkedContent(doc, page.index, false)) ?? [];
    const own = events.filter((e) => e.mcid !== undefined && e.form === undefined);
    const inForms = events.filter((e) => e.mcid !== undefined && e.form !== undefined);
    if (inForms.some((e) => e.form?.structParents === null)) {
      throw new Fallback('XOBJECT_WITHOUT_STRUCT_PARENTS');
    }
    const structParents = integerOf(get(page.dict, 'StructParents'));
    if (own.length > 0 && structParents === null) throw new Fallback('PAGE_WITHOUT_STRUCT_PARENTS');
    // pdfjs の id はページのオブジェクト番号から作る（フォーム XObject の中の MCID も同じ）
    if (!page.ref) continue;
    const pageObjNum = page.ref.objectNumber;

    const items: Array<{ key: number; mcid: number }> = [
      ...own.map((e) => ({ key: structParents as number, mcid: e.mcid as number })),
      ...inForms.map((e) => ({
        key: e.form?.structParents as number,
        mcid: e.mcid as number,
      })),
    ];
    for (const { key, mcid } of items) {
      const array = await arrayOf(key);
      const parent = array[mcid];
      if (parent === undefined || parent.kind === 'null') {
        throw new Fallback('MCID_NOT_IN_PARENT_TREE');
      }
      const id = `p${pageObjNum}R_mc${mcid}`;
      covered.add(id);
      const replacement = await replacementAbove(parent);
      if (replacement !== null) map.set(id, replacement);
    }
  }
  return { map, scope: { method: 'parentTree' }, covered };
}

/**
 * Fold a page's pdfjs items into positioned text, substituting `/ActualText`.
 *
 * A replaced region collapses to a single item carrying the replacement string,
 * placed at the first glyph it replaced and as wide as the region — so the
 * caller's Y/X sort still puts it where the reader sees it. A region containing
 * no glyphs at all (replacement text over a Figure, say) inherits the previous
 * item's position, which is the only ordering information available.
 *
 * @param structActualText MCID → replacement, from `buildStructActualTextMap`.
 * @param spanActualText   Begin-marker index → replacement, from the content
 *                         stream scan. Undefined when alignment is unknown.
 */
export function foldActualText(
  rawItems: RawItem[],
  structActualText: ReadonlyMap<string, string>,
  spanActualText: ReadonlyMap<number, string> | undefined,
): PositionedText[] {
  const out: PositionedText[] = [];

  /** How many marked-content sequences are currently open. */
  let depth = 0;
  let beginIndex = -1;

  /** The replacement currently being accumulated, if any. */
  let open: {
    text: string;
    depth: number;
    transform: number[] | null;
    minX: number;
    maxX: number;
    height: number;
  } | null = null;

  /** True while nothing but the closing of a replacement has been emitted. */
  let lastEmittedWasReplacement = false;
  let sawTextSinceReplacement = true;
  let lastTransform: number[] | null = null;
  let lastHeight = 0;

  const closeOpen = (): void => {
    if (!open) return;
    const transform = open.transform ?? lastTransform ?? [1, 0, 0, 1, 0, 0];
    const width = open.transform ? Math.max(0, open.maxX - open.minX) : 0;
    out.push({
      str: open.text,
      transform,
      width,
      height: open.height || lastHeight,
      replacement: {
        // §14.9.4: "If each of two (or more) consecutive structure or
        // marked-content sequences has an ActualText entry, they shall be
        // treated as if no word break is present between them." Consecutive
        // means nothing came between — hence `sawTextSinceReplacement`.
        adjacentToPrevious: lastEmittedWasReplacement && !sawTextSinceReplacement,
      },
    });
    lastEmittedWasReplacement = true;
    sawTextSinceReplacement = false;
    lastTransform = transform;
    open = null;
  };

  for (const item of rawItems) {
    const type = item.type;

    if (type === 'beginMarkedContent' || type === 'beginMarkedContentProps') {
      beginIndex++;
      // Already inside a replacement? The outer one covers this too: §14.9.4
      // makes ActualText a substitution for everything the sequence encloses.
      const replacementText: string | undefined = open
        ? undefined
        : (spanActualText?.get(beginIndex) ??
          (item.id ? structActualText.get(item.id) : undefined));

      if (replacementText !== undefined) {
        open = { text: replacementText, depth, transform: null, minX: 0, maxX: 0, height: 0 };
      }
      depth++;
      continue;
    }

    if (type === 'endMarkedContent') {
      if (depth > 0) depth--;
      if (open && depth === open.depth) closeOpen();
      continue;
    }

    if (type !== undefined) continue; // an unrecognised marker

    // A text item.
    const transform = item.transform;
    const width = item.width ?? 0;
    const height = item.height ?? 0;

    if (open) {
      // Swallowed by the replacement, but its geometry positions it.
      if (transform) {
        if (!open.transform) {
          open.transform = transform;
          open.minX = transform[4];
          open.maxX = transform[4] + width;
          open.height = height;
        } else {
          open.maxX = Math.max(open.maxX, transform[4] + width);
        }
      }
      continue;
    }

    // `hasEOL` は「この項目の後で行が変わる」という印で、文字の無い項目の印ではない。
    // pdf.js の appendEOL() は、書きかけの文字列があればその項目に hasEOL を付けて返し、
    // 無いときだけ `str: ''` の項目を返す（#136）。行の区切りは itemsToText が Y 座標で
    // 決めるので、ここでは改行を足さない（足すと行の間が 2 つの改行になる）。
    const str = item.str ?? '';
    if (!transform) continue;
    lastTransform = transform;
    if (height) lastHeight = height;
    if (!str) continue;

    out.push({ str, transform, width, height });
    lastEmittedWasReplacement = false;
    sawTextSinceReplacement = true;
  }

  closeOpen();
  return out;
}

/**
 * Build the `Span`-level replacement map for one page, or `undefined` when the
 * content stream and pdfjs disagree about how many marked-content sequences the
 * page has (see the module comment for why that is fatal to the alignment).
 *
 * @param pageIndex 0-based.
 * @param pdfjsBeginCount How many begin markers pdfjs reported for the page.
 * @param lockedOut 暗号化されていて鍵が導けなかった（`lockedOut(scope)`）。
 */
export async function buildSpanActualTextMap(
  doc: PdfDocument,
  pageIndex: number,
  pdfjsBeginCount: number,
  lockedOut: boolean,
): Promise<Map<number, string> | undefined> {
  const events = await scanPageMarkedContent(doc, pageIndex, lockedOut);
  if (!events) return pdfjsBeginCount === 0 ? new Map() : undefined;

  const begins = events.filter((e) => e.kind === 'begin');
  if (begins.length !== pdfjsBeginCount) return undefined;

  const map = new Map<number, string>();
  begins.forEach((event, index) => {
    if (event.actualText !== undefined) map.set(index, event.actualText);
  });
  return map;
}
