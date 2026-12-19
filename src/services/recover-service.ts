/**
 * `@normativepdf/recover` の上に立つ読み口。**pdf-lib 撤去の受け皿**である。
 *
 * pdf-lib は「読めたか」を返さない —— 読めなかったものを黙って落とし、
 * 呼び出し側は `catch` で `false` を返すしかなかった。recover の `openDocument` は
 * `DocumentScope` で「どこまで読んだか」を申告するので、0.14.0 で `ReadingScope` に
 * 入れた「行われなかった読み」と同じ形で扱える。
 *
 * 🔴 このファイルは**判定を書かない**。`scope` は「どこまで読んだか」であって
 * 「条文に適合しているか」ではない（ADR-0010）。適合の判定は呼び出し側にある。
 *
 * L1（2026-08-31）では `detectEncryption` 1 本だけを移した。振る舞いは変えていない
 * —— 引数も戻り値も、読めなかったときに `false` を返すことも、pdf-lib 版のままである。
 * 撤去の A/B が「pdf-lib と recover の答えの違い」だけを写すようにするためで、
 * 握り潰しを直すのは A/B を採ったあとの別の段に置く（§L1 の後）。
 */

import {
  asArray,
  asDict,
  asRef,
  type DocumentScope,
  get,
  numberOf,
  type OpenedDocument,
  openDocument,
  refKey,
  resolved,
} from '@normativepdf/recover';
import {
  type CosDict,
  type CosObject,
  inheritedAttribute,
  type PageEntry,
  type PdfDocument,
  readPageTree,
} from 'normativepdf';
import type { ObjectRect } from '../types.js';
import { readPdfFileShared } from '../utils/pdf-helpers.js';
import { sharedFileByteSource } from './file-byte-source.js';

export type { DocumentScope, OpenedDocument };

/**
 * ファイルを開く。`loadWithPdfLib` の置き換え先で、**`scope` を捨てない**のが違いである。
 *
 * pdf-lib 版は `PDFDocument` だけを返していたので、呼び出し側は
 * 「読めたのか」「どこまで読めたのか」を訊けなかった。`scope` は
 * `recovered` / `authenticated` / `chainStop` などを持つ（判定ではなく射程）。
 *
 * バイト列は、同じツールの呼び出しの中のほかの読みと共有する（#61）。
 * `openDocument` は渡したバイト列を書き換えない。
 */
export async function openPdf(filePath: string): Promise<OpenedDocument> {
  // ツールの呼び出しの中では、ファイル全体を読まずに範囲ごとに読む（#59 の段階 4）
  const source = sharedFileByteSource(filePath);
  return openDocument(source ? await source : await readPdfFileShared(filePath));
}

/** バイト列から開く（`read_url` はパスを持たない）。 */
export async function openPdfFromData(data: Uint8Array): Promise<OpenedDocument> {
  return openDocument(data);
}

/**
 * 暗号化されていて鍵が導けなかったか。**このとき間接オブジェクトは 1 つも読めない**
 * —— normativepdf は暗号文を平文の顔で返さない（ADR-0008）。
 * pdf-lib の `ignoreEncryption: true` は復号せずに構造だけ歩けたので、ここは
 * 振る舞いが変わる。読めなかったことを申告するのは呼び出し側の仕事である。
 */
export function lockedOut(scope: DocumentScope): boolean {
  return scope.encrypted && !scope.authenticated;
}

/**
 * catalog（trailer の `/Root` が指す辞書。ISO 32000-2 §7.7.2）を読む。
 *
 * 🔴 **読めなかったことと、項目が無いことを分けて返す**（#50）。0.20.x までは 10 か所が
 * `getCatalog().catch(() => null)` で失敗を `null` に畳み、`/MarkInfo` が無いのと同じに
 * 扱って「タグが無い」「AcroForm が無い」と答えていた。#39（鍵を導けない文書）と同じ形。
 * 取り出すと例外になる・辞書でないものを指す、のどちらも `unreadable: true` にする。
 */
export async function readCatalog(
  doc: PdfDocument,
): Promise<{ catalog: CosDict | null; unreadable: boolean }> {
  let raw: unknown;
  try {
    raw = await doc.getCatalog();
  } catch {
    return { catalog: null, unreadable: true };
  }
  const catalog = asDict(raw as CosObject);
  return { catalog, unreadable: catalog === null };
}

/**
 * catalog を読めなかったときの note（#50）。鍵の件（#39）と同じ趣旨で、**読めなかった**
 * ことと、それが項目の無い文書という意味ではないことを書く。
 */
export const CATALOG_UNREADABLE_NOTE =
  "The document catalog (the dictionary the trailer's /Root points to, ISO 32000-2 §7.7.2) " +
  'could not be read, so the structure tree could not be looked for. This is not a document ' +
  'without tags: whether it is tagged is unknown.';

/**
 * trailer に `/Encrypt` があるか（ISO 32000-2 §7.6）。
 *
 * 🔴 **読めなかったときも `false` を返す。** これは「暗号化されていない」ではなく
 * 「見に行けなかった」なのに、同じ顔をしている。pdf-lib 版からそのまま持ってきた
 * 振る舞いで、L1 の A/B で差が出ないようにするために残してある。
 * 呼び出し元は `pdfjs-service.ts` の `metadata.isEncrypted` 1 箇所だけで、
 * そこは `summarize` を経て pdf-read Phase 1 の停止条件になる。
 *
 * 鍵が導けるかは見ない（`scope.authenticated`）。`/Encrypt` の有無は §7.6.2 が
 * 暗号化の対象から外しているので、パスワード無しでも読める。
 */
export async function detectEncryption(filePath: string): Promise<boolean> {
  try {
    const source = sharedFileByteSource(filePath);
    const { scope } = await openDocument(source ? await source : await readPdfFileShared(filePath));
    return scope.encrypted;
  } catch {
    return false;
  }
}

/* ---------------- ページの箱（locate_objects と extract_structured_text が共有する） ---------------- */

export async function numberArray(
  doc: PdfDocument,
  value: CosObject | undefined,
): Promise<number[] | null> {
  const array = asArray(await resolved(doc, value));
  if (!array) return null;
  const numbers: number[] = [];
  for (const item of array.items) {
    const n = numberOf(await resolved(doc, item));
    if (n === null) return null;
    numbers.push(n);
  }
  return numbers;
}

/**
 * ページの矩形。**pdf-lib の `getCropBox()` と同じ順で決める**（A/B のため）:
 *
 *   1. 継承込みの `/CropBox` が 4 要素の数の配列なら、それ
 *   2. 配列でない・無いなら `/MediaBox` へ落ちる
 *   3. `/CropBox` が配列だが 4 要素でない、または数でない要素を含むなら、
 *      pdf-lib は `asRectangle()` が投げて **`/MediaBox` へは落ちない**。矩形は付かない
 *
 * 🔴 正規化しない。pdf-lib の `asRectangle` は `{x: llx, width: urx - llx}` を返し、
 * 呼び出し側が `x2 = x + width` に戻すので、逆順の矩形は逆順のまま出ていた。
 */
export async function pageBox(doc: PdfDocument, page: PageEntry): Promise<ObjectRect | null> {
  const crop = await resolved(doc, inheritedAttribute(page, 'CropBox'));
  const cropArray = asArray(crop);
  if (cropArray) {
    const values = await numberArray(doc, crop ?? undefined);
    // 4 要素の数でなければ pdf-lib は投げる —— MediaBox へは落ちない
    if (values === null || values.length !== 4) return null;
    return { x1: values[0], y1: values[1], x2: values[2], y2: values[3] };
  }
  const media = await numberArray(doc, inheritedAttribute(page, 'MediaBox'));
  if (media === null || media.length !== 4) return null;
  return { x1: media[0], y1: media[1], x2: media[2], y2: media[3] };
}

/* ---------------- 注釈辞書の /Rect（inspect_annotations。#107） ---------------- */

/** 1 ページの注釈の /Rect。間接オブジェクトの注釈は参照で、直接書かれた注釈は /Annots の順で引く */
export interface PageAnnotationRects {
  /** `refKey`（`"12 0 R"`）→ 並べ直した /Rect。無い・4 つの有限の数でないときは null */
  byRef: Map<string, number[] | null>;
  /** /Annots に直接書かれた注釈の /Rect（/Annots の中の順） */
  direct: Array<number[] | null>;
}

/**
 * /Rect を `[左下の x, 左下の y, 右上の x, 右上の y]` に並べ直す（ISO 32000-2 §7.9.5）。
 * 4 つの有限の数でなければ null（SPEC-READER-INSPECT-ANNOTATIONS-004）。
 */
export function normaliseRectArray(values: number[] | null): number[] | null {
  if (values?.length !== 4 || values.some((v) => !Number.isFinite(v))) return null;
  const [a, b, c, d] = values;
  return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
}

/**
 * 指定したページの注釈辞書の /Rect を、ファイルに書かれた値のまま読む（SPEC-READER-INSPECT-ANNOTATIONS-004）。
 *
 * 🔴 pdfjs の注釈の `rect` は表示のための矩形で、ファイルの /Rect と違うことがある。
 * /AP の無い Text 注釈は 22×22 のアイコンの大きさ、/AP の無い Line 注釈は線から作った外接矩形、
 * /Rect の無い注釈は `[0, 0, 0, 0]` になる（pdfjs-dist 4.10.38）。§12.5.3 の NoZoom・NoRotate は
 * 表示ソフトが /Rect を変えてはならない（shall not）と書いており、注釈がどこにあるかの値は /Rect である。
 *
 * ページの木を辿れないときは null を返す（呼び出し側はすべての rect を null にする）。
 */
export async function readAnnotationRects(
  filePath: string,
  pageNumbers: number[],
): Promise<Map<number, PageAnnotationRects> | null> {
  let doc: PdfDocument;
  try {
    const opened = await openPdf(filePath);
    if (lockedOut(opened.scope)) return null;
    doc = opened.doc;
  } catch {
    return null;
  }
  const tree = await readPageTree(doc).catch(() => null);
  if (!tree) return null;

  const wanted = new Set(pageNumbers);
  const result = new Map<number, PageAnnotationRects>();
  for (const page of tree.pages) {
    const pageNumber = page.index + 1;
    if (!wanted.has(pageNumber)) continue;
    const rects: PageAnnotationRects = { byRef: new Map(), direct: [] };
    result.set(pageNumber, rects);
    const annots = asArray(await resolved(doc, get(page.dict, 'Annots')).catch(() => null));
    if (!annots) continue;
    for (const entry of annots.items) {
      const ref = asRef(entry);
      let rect: number[] | null = null;
      try {
        const dict = asDict(await resolved(doc, entry));
        rect = normaliseRectArray(await numberArray(doc, get(dict, 'Rect')));
      } catch {
        rect = null;
      }
      if (ref) rects.byRef.set(refKey(ref), rect);
      else rects.direct.push(rect);
    }
  }
  return result;
}
