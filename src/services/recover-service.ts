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
  nameOf,
  numberOf,
  type OpenedDocument,
  openDocument,
  refKey,
  resolved,
  tryResolve,
} from '@normativepdf/recover';
import {
  type CosDict,
  type CosObject,
  inheritedAttribute,
  type PageEntry,
  type PdfDocument,
  readPageTree,
} from 'normativepdf';
import type {
  AfterEofScope,
  AnnotationAppearance,
  AppearanceKind,
  CrossReferenceScope,
  ObjectRect,
} from '../types.js';
import { readPdfFileShared } from '../utils/pdf-helpers.js';
import { sharedFileByteSource } from './file-byte-source.js';
import { fileIdentityOf, noteDocumentOrigin } from './struct-tree-cache.js';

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
  // 開く前のファイルの大きさと更新時刻を覚える（読んだ構造木の取り置きの鍵。
  // SPEC-READER-STRUCT-TREE-003）
  const identity = await fileIdentityOf(filePath);
  const source = sharedFileByteSource(filePath);
  const opened = await openDocument(source ? await source : await readPdfFileShared(filePath));
  noteDocumentOrigin(opened.doc, identity);
  return opened;
}

/** バイト列から開く（`read_url` はパスを持たない）。 */
export async function openPdfFromData(data: Uint8Array): Promise<OpenedDocument> {
  return openDocument(data);
}

/**
 * 相互参照表を作り直して読んだか（SPEC-READER-COMMON-ERRORS-018）。作り直していなければ undefined。
 *
 * 🔴 `recovered` ではなく `reconstructed` を見る。古い `startxref` から読めた文書は、
 * ファイルの相互参照表で読んでいる（作り直していない）。
 */
export function crossReferenceOf(scope: DocumentScope): CrossReferenceScope | undefined {
  if (!scope.reconstructed) return undefined;
  return {
    status: 'rebuilt',
    reason: scope.refusal ?? 'the cross-reference table could not be read',
  };
}

/**
 * 最後の `%%EOF` の後ろに空白でないバイトがあるか（SPEC-READER-COMMON-ERRORS-020、#151）。
 * 無ければ undefined。
 *
 * 増分更新（ISO 32000-2 §7.5.6）の途中で切れたファイルは、最後の `startxref` が前の版の
 * ものになり、前の版としてエラーなく読める。相互参照表は書かれたとおりに読めているので、
 * `scope.crossReference` には何も出ない。§7.5.5 はファイルの最後の行が `%%EOF` だけである
 * ことを求める。ここで返すのは観測で、「途中で切れた」は見立て、合否は言わない。
 */
export function afterEofOf(scope: DocumentScope): AfterEofScope | undefined {
  const measured = scope.afterEof;
  if (!measured || measured.bytes === 0) return undefined;
  const { bytes, objects } = measured;
  return {
    bytes,
    objects,
    reason:
      objects > 0
        ? `${objects} object definition(s) (${bytes} byte(s)) follow the last %%EOF marker. An ` +
          'incremental update was probably cut short: this result is the revision before it, ' +
          'and the objects after the marker were not read'
        : `${bytes} byte(s) that are not white space follow the last %%EOF marker, with no ` +
          'object definition among them',
  };
}

/** ファイルを開いて `afterEofOf` を返す。開けないときは undefined（理由はほかの読みが返す）。 */
export async function afterEofOfFile(filePath: string): Promise<AfterEofScope | undefined> {
  try {
    return afterEofOf((await openPdf(filePath)).scope);
  } catch {
    return undefined;
  }
}

/** Markdown の応答に書く 1 行（SPEC-READER-COMMON-ERRORS-020） */
export function formatAfterEofLine(afterEof: AfterEofScope): string {
  return `- After the last %%EOF: ${afterEof.reason}`;
}

/** 結果に `scope.afterEof` を足す。後ろが空白だけなら、結果をそのまま返す。 */
export function withAfterEof<T extends { scope?: object }>(
  value: T,
  afterEof: AfterEofScope | undefined,
): T {
  if (!afterEof) return value;
  return { ...value, scope: { ...value.scope, afterEof } };
}

/** Markdown の本文の最初の見出しの後ろに 1 行を足す。後ろが空白だけなら、本文をそのまま返す。 */
export function markdownWithAfterEof(
  markdown: string,
  afterEof: AfterEofScope | undefined,
): string {
  if (!afterEof) return markdown;
  const line = formatAfterEofLine(afterEof);
  const lines = markdown.split('\n');
  const heading = lines.findIndex((l) => l.startsWith('#'));
  if (heading < 0) return `${line}\n\n${markdown}`;
  lines.splice(heading + 1, 0, '', line);
  return lines.join('\n');
}

/**
 * 切れたファイルを読んだことを書く 2 つの項目（SPEC-READER-COMMON-ERRORS-018・020）を、
 * ファイルを 1 回開いて取る。SPEC-READER-COMMON-ERRORS-022・023 のツールが使う。
 * 開けないときは、どちらも無し（理由はほかの読みが返す）。
 */
export interface FileNotes {
  crossReference?: CrossReferenceScope;
  afterEof?: AfterEofScope;
}

export async function fileNotesOf(filePath: string): Promise<FileNotes> {
  try {
    const { scope } = await openPdf(filePath);
    const crossReference = crossReferenceOf(scope);
    const afterEof = afterEofOf(scope);
    return {
      ...(crossReference ? { crossReference } : {}),
      ...(afterEof ? { afterEof } : {}),
    };
  } catch {
    return {};
  }
}

/** 結果の `scope` に 2 つの項目を足す。どちらも無ければ、結果をそのまま返す（`scope` も増やさない）。 */
export function withFileNotes<T extends { scope?: object }>(value: T, notes: FileNotes): T {
  return withAfterEof(withCrossReference(value, notes.crossReference), notes.afterEof);
}

/** Markdown の応答に書く行。相互参照表、`%%EOF` の後ろ、の順。どちらも無ければ空。 */
export function fileNoteLines(notes: FileNotes): string[] {
  return [
    ...(notes.crossReference ? [formatCrossReferenceLine(notes.crossReference)] : []),
    ...(notes.afterEof ? [formatAfterEofLine(notes.afterEof)] : []),
  ];
}

/** Markdown の本文の最初の見出しの後ろに行を足す。どちらも無ければ、本文をそのまま返す。 */
export function markdownWithFileNotes(markdown: string, notes: FileNotes): string {
  return markdownWithCrossReference(
    markdownWithAfterEof(markdown, notes.afterEof),
    notes.crossReference,
  );
}

/**
 * `inspect_signatures` の `note` に足す文（SPEC-READER-INSPECT-SIGNATURES-006）。
 * 数は読んだ版から数えたままにし、読んでいない分があることだけを書く。
 */
export const SIGNATURES_AFTER_EOF_NOTE =
  'Object definitions follow the last %%EOF marker (scope.afterEof): an incremental update was ' +
  'probably cut short, and the revision before it is what was read. Signature fields in the ' +
  'objects after the marker are not counted, so this does not mean the document has no further ' +
  'signature.';

/** ファイルを開いて `crossReferenceOf` を返す。開けないときは undefined（理由はほかの読みが返す）。 */
export async function crossReferenceOfFile(
  filePath: string,
): Promise<CrossReferenceScope | undefined> {
  try {
    return crossReferenceOf((await openPdf(filePath)).scope);
  } catch {
    return undefined;
  }
}

/** Markdown の応答に書く 1 行（SPEC-READER-COMMON-ERRORS-018） */
export function formatCrossReferenceLine(crossReference: CrossReferenceScope): string {
  return (
    '- Cross-reference table: rebuilt from the objects found in the file, because the one in ' +
    `the file could not be read (${crossReference.reason}). This result covers only the ` +
    'objects that are in the file (status: rebuilt)'
  );
}

/** 結果に `scope.crossReference` を足す。作り直していなければ、結果をそのまま返す。 */
export function withCrossReference<T extends { scope?: object }>(
  value: T,
  crossReference: CrossReferenceScope | undefined,
): T {
  if (!crossReference) return value;
  return { ...value, scope: { ...value.scope, crossReference } };
}

/** Markdown の本文の最初の見出しの後ろに 1 行を足す。作り直していなければ、本文をそのまま返す。 */
export function markdownWithCrossReference(
  markdown: string,
  crossReference: CrossReferenceScope | undefined,
): string {
  if (!crossReference) return markdown;
  const line = formatCrossReferenceLine(crossReference);
  const lines = markdown.split('\n');
  const heading = lines.findIndex((l) => l.startsWith('#'));
  if (heading < 0) return `${line}\n\n${markdown}`;
  lines.splice(heading + 1, 0, '', line);
  return lines.join('\n');
}

/**
 * 作り直した相互参照表で読んだ文書で、`value` が参照で、その参照先がファイルに無いときに、
 * そのオブジェクト番号を返す。参照でない・参照先がある・表を作り直していないときは null。
 *
 * 存在しないオブジェクトへの参照は null オブジェクトと同じに読める（§7.3.10）ので、
 * 途中で切れたファイルでは「null と書かれている」のと「切れた位置より後ろにあった」のが
 * 同じ値になる。ここで分ける。
 */
export async function missingTarget(
  doc: PdfDocument,
  scope: DocumentScope,
  value: CosObject | undefined,
): Promise<number | null> {
  if (!scope.reconstructed) return null;
  const ref = asRef(value);
  if (!ref) return null;
  const lookup = await tryResolve(doc, value);
  if (lookup.unreadable || lookup.value === null || lookup.value.kind === 'null') {
    return ref.objectNumber;
  }
  return null;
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

/* ---------------- 注釈辞書の /Rect・/AP・/AS（inspect_annotations。#107・#93） ---------------- */

/** ファイルの注釈辞書から読んだ値（SPEC-READER-INSPECT-ANNOTATIONS-004〜008） */
export interface FileAnnotationEntry {
  /** 並べ直した /Rect。無い・4 つの有限の数でないときは null */
  rect: number[] | null;
  /** 外観辞書の形。/AP が無ければ null */
  appearance: AnnotationAppearance | null;
  /** /AS の名前。無ければ null */
  appearanceState: string | null;
}

/** 1 ページの注釈。間接オブジェクトの注釈は参照で、直接書かれた注釈は /Annots の順で引く */
export interface PageAnnotationEntries {
  /** `refKey`（`"12 0 R"`）→ ファイルの値 */
  byRef: Map<string, FileAnnotationEntry>;
  /** /Annots に直接書かれた注釈の値（/Annots の中の順） */
  direct: FileAnnotationEntry[];
}

/** 注釈辞書そのものを読めなかったときの値。/AP があるかも分からないので、3 つとも unreadable */
export function unreadableAppearance(): AnnotationAppearance {
  return {
    normal: 'unreadable',
    rollover: 'unreadable',
    down: 'unreadable',
    states: null,
    sameAsNormal: { rollover: null, down: null },
  };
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
 * 値を解決し、読めなかったかを返す。作り直した相互参照表で参照先が無いときも読めなかったとする
 * （§7.3.10 では無いオブジェクトへの参照は null だが、表を作り直したときは無いのか読めないのかを
 * 分けられない。#79・SPEC-READER-INSPECT-ANNOTATIONS-008）。
 */
async function lookUp(
  doc: PdfDocument,
  raw: CosObject | undefined,
  reconstructed: boolean,
): Promise<{ value: CosObject | null; unreadable: boolean }> {
  if (raw === undefined) return { value: null, unreadable: false };
  const lookup = await tryResolve(doc, raw).catch(() => ({ value: null, unreadable: true }));
  if (lookup.unreadable) return { value: null, unreadable: true };
  const value = lookup.value?.kind === 'null' ? null : lookup.value;
  if (value === null && reconstructed && asRef(raw)) return { value: null, unreadable: true };
  return { value, unreadable: false };
}

/** `N`・`R`・`D` の 1 つの形（§12.5.5 Table 170） */
function kindOf(entry: { value: CosObject | null; unreadable: boolean }): AppearanceKind {
  if (entry.unreadable) return 'unreadable';
  if (entry.value === null) return 'absent';
  if (entry.value.kind === 'stream') return 'stream';
  if (entry.value.kind === 'dict') return 'subdict';
  // ストリームでも辞書でもない値（Table 170 に反する）は、外観として読めないので unreadable
  return 'unreadable';
}

/** `R`（または `D`）と `N` が同じ間接参照か（SPEC-READER-INSPECT-ANNOTATIONS-007） */
function sameRef(
  normal: CosObject | undefined,
  other: CosObject | undefined,
  otherKind: AppearanceKind,
): boolean | null {
  if (otherKind === 'absent' || otherKind === 'unreadable') return null;
  const a = normal ? asRef(normal) : null;
  const b = other ? asRef(other) : null;
  if (!a || !b) return null;
  return refKey(a) === refKey(b);
}

/** 注釈辞書の /AP を読む（SPEC-READER-INSPECT-ANNOTATIONS-005〜008） */
async function readAppearance(
  doc: PdfDocument,
  annot: CosDict,
  reconstructed: boolean,
): Promise<AnnotationAppearance | null> {
  const ap = await lookUp(doc, get(annot, 'AP'), reconstructed);
  if (ap.unreadable) return unreadableAppearance();
  const apDict = asDict(ap.value);
  if (!apDict) return null;
  const rawN = get(apDict, 'N');
  const rawR = get(apDict, 'R');
  const rawD = get(apDict, 'D');
  const n = await lookUp(doc, rawN, reconstructed);
  const r = await lookUp(doc, rawR, reconstructed);
  const d = await lookUp(doc, rawD, reconstructed);
  const normal = kindOf(n);
  const rollover = kindOf(r);
  const down = kindOf(d);
  const nDict = normal === 'subdict' ? asDict(n.value) : null;
  return {
    normal,
    rollover,
    down,
    // Map は書かれた順を保つ（ファイルの順）
    states: nDict ? [...nDict.entries.keys()] : null,
    sameAsNormal: { rollover: sameRef(rawN, rawR, rollover), down: sameRef(rawN, rawD, down) },
  };
}

/**
 * 指定したページの注釈辞書の /Rect・/AP・/AS を、ファイルに書かれた値のまま読む
 * （SPEC-READER-INSPECT-ANNOTATIONS-004〜008）。
 *
 * 🔴 pdfjs の注釈の `rect` は表示のための矩形で、ファイルの /Rect と違うことがある。
 * /AP の無い Text 注釈は 22×22 のアイコンの大きさ、/AP の無い Line 注釈は線から作った外接矩形、
 * /Rect の無い注釈は `[0, 0, 0, 0]` になる（pdfjs-dist 4.10.38）。§12.5.3 の NoZoom・NoRotate は
 * 表示ソフトが /Rect を変えてはならない（shall not）と書いており、注釈がどこにあるかの値は /Rect である。
 *
 * 🔴 pdfjs の `hasAppearance` は「通常の外観ストリームを選べたか」で、`NeedAppearances` が真で
 * 値のある Widget でも真になる。/AP に何があるかは、ここでファイルから読む（#93）。
 *
 * ページの木を辿れないときは null を返す（呼び出し側はすべての注釈を読めなかったとする）。
 */
export async function readAnnotationEntries(
  filePath: string,
  pageNumbers: number[],
): Promise<Map<number, PageAnnotationEntries> | null> {
  let doc: PdfDocument;
  let reconstructed: boolean;
  try {
    const opened = await openPdf(filePath);
    if (lockedOut(opened.scope)) return null;
    doc = opened.doc;
    reconstructed = opened.scope.reconstructed;
  } catch {
    return null;
  }
  const tree = await readPageTree(doc).catch(() => null);
  if (!tree) return null;

  const wanted = new Set(pageNumbers);
  const result = new Map<number, PageAnnotationEntries>();
  for (const page of tree.pages) {
    const pageNumber = page.index + 1;
    if (!wanted.has(pageNumber)) continue;
    const entries: PageAnnotationEntries = { byRef: new Map(), direct: [] };
    result.set(pageNumber, entries);
    const annots = asArray(await resolved(doc, get(page.dict, 'Annots')).catch(() => null));
    if (!annots) continue;
    for (const item of annots.items) {
      const ref = asRef(item);
      let entry: FileAnnotationEntry;
      try {
        const dict = asDict(await resolved(doc, item));
        if (!dict) throw new Error('not a dictionary');
        entry = {
          rect: normaliseRectArray(await numberArray(doc, get(dict, 'Rect'))),
          appearance: await readAppearance(doc, dict, reconstructed),
          appearanceState: nameOf((await resolved(doc, get(dict, 'AS')).catch(() => null)) ?? null),
        };
      } catch {
        entry = { rect: null, appearance: unreadableAppearance(), appearanceState: null };
      }
      if (ref) entries.byRef.set(refKey(ref), entry);
      else entries.direct.push(entry);
    }
  }
  return result;
}
