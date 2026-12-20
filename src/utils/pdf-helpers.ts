/**
 * PDF-specific utility functions.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { readFile, stat } from 'node:fs/promises';
import {
  fileSizeCeilingBytes,
  MAX_FILE_SIZE_CEILING_ENV,
  MAX_FILE_SIZE_ENV,
  maxFileSizeBytes,
} from '../constants.js';
import { NEXT_ACTIONS, type NextAction } from '../errors.js';
import {
  fileTooLargeError,
  MAX_WHOLE_READ_BYTES,
  overCeilingError,
  PdfReaderError,
  validatePdfPath,
  wholeReadTooLargeError,
} from './error-handler.js';

/**
 * `readFile` が返した `Buffer` を、複製を作らずに `Uint8Array` として渡す（#61）。
 *
 * 🔴 `new Uint8Array(buffer)` は**複製を作る**。0.24.0 まではこれで、読むたびに
 * ファイル 2 つ分のメモリーを使っていた（800 MiB の文書の `get_page_count` で 1.7 GiB）。
 *
 * 返す配列は、裏の `ArrayBuffer` を丸ごと持つ。受け取った側が別のスレッドへ渡して
 * 手放してよい（文字の抽出の部品と描画がそうする）。`Buffer` が Node の共有の領域の
 * 一部だったとき（`byteOffset` が 0 でない、または裏の領域のほうが長い）は、その領域を
 * 手放させないために複製する。
 */
function ownedBytes(buffer: Buffer): Uint8Array<ArrayBuffer> {
  const backing = buffer.buffer;
  if (
    backing instanceof ArrayBuffer &&
    buffer.byteOffset === 0 &&
    backing.byteLength === buffer.byteLength
  ) {
    return new Uint8Array(backing, 0, buffer.byteLength);
  }
  return new Uint8Array(buffer);
}

/**
 * Read a PDF file into a Uint8Array with size validation.
 *
 * The whole file is read into memory, so the size limit applies here
 * (`PDF_READER_MAX_FILE_SIZE_MB`, SPEC-READER-COMMON-ERRORS-009 and 011).
 *
 * 呼ぶたびに新しい配列を返す。**受け取った側のもの**で、手放しても書き換えてもよい。
 * 同じ呼び出しの中で何度も読む側（`recover-service`）は `readPdfFileShared` を使う。
 */
export async function readPdfFile(filePath: string): Promise<Uint8Array<ArrayBuffer>> {
  validatePdfPath(filePath);

  const fileStats = await stat(filePath);
  assertWholeReadAllowed(filePath, fileStats.size);

  return ownedBytes(await readFile(filePath));
}

/**
 * `pages` を渡せば全体を読まずに済むツール（#59 の段階 2b。文字の抽出の部品は `pages` を
 * 受け取れば範囲だけを読む。`extract_structured_text` は #67 から）。`summarize`・
 * `extract_tables` は `pages` の有無にかかわらず全体を読むので入れない。
 */
const PAGE_RANGE_TOOLS = new Set([
  'read_text',
  'search_text',
  'read_images',
  'inspect_annotations',
  'extract_structured_text',
]);

/**
 * いまの呼び出しで、`filePath` を全体を読まずに読む手（同じツールに `pages` を渡す）。
 * 呼び出しの外・`pages` を受け取れないツール・すでに `pages` を渡しているとき・別のファイル
 * のときは `undefined`。
 */
function passPagesFor(filePath: string): NextAction | undefined {
  const tool = sharedReads.getStore()?.tool;
  if (!tool || !PAGE_RANGE_TOOLS.has(tool.name)) return undefined;
  if (tool.args.pages !== undefined || tool.args.filePath !== filePath) return undefined;
  const extra = tool.name === 'search_text' ? { query: tool.args.query } : {};
  return NEXT_ACTIONS.passPages(tool.name, filePath, extra);
}

/**
 * ファイル全体をメモリーに読む読みを、ファイルの大きさで許すかを確かめる。
 *
 * 1. 2,147,483,647 バイトを超えるファイルは、上限の値にかかわらず断る（Node の `fs.readFile`
 *    が読めない。SPEC-READER-COMMON-ERRORS-011）。上限を上げる手は案内しない。
 * 2. 上限を超えるファイルは断る（SPEC-READER-COMMON-ERRORS-009）。`pages` を渡せば全体を
 *    読まずに済むツールなら、その手を先に案内する。
 */
export function assertWholeReadAllowed(filePath: string, sizeBytes: number): void {
  const pages = passPagesFor(filePath);
  if (sizeBytes > MAX_WHOLE_READ_BYTES) {
    throw wholeReadTooLargeError({
      sizeBytes,
      next: pages ?? NEXT_ACTIONS.passPages('read_text', filePath),
    });
  }
  enforceFileSizeLimit(sizeBytes, { before: pages });
}

/**
 * ローカルのファイルの大きさを上限と比べ、超えていれば `FILE_TOO_LARGE` を投げる
 * （SPEC-READER-COMMON-ERRORS-009）。全オブジェクトを解析する読み（`analyzeStructure`）と、
 * 相互参照表を組み直すために全体を読む範囲読み（`FileRangeTransport`・`FileByteSource`）が使う。
 * 範囲だけを読む読みには当てない（#59 の段階 5・案 C）。
 */
export function assertWithinFileSizeLimit(sizeBytes: number, store?: CallStore): void {
  enforceFileSizeLimit(sizeBytes, { store });
}

/** 基準を超えるファイルを、承諾のうえで読んだこと（SPEC-READER-COMMON-ERRORS-014） */
export interface LargeFileConsent {
  sizeBytes: number;
  limitBytes: number;
  ceilingBytes: number;
  consent: 'argument';
}

/**
 * 大きさの上限を当てる（SPEC-READER-COMMON-ERRORS-009・014〜016）。
 *
 * - 基準以下なら何もしない
 * - 基準を超え、いまの呼び出しの引数が `allowLargeFile: true` で、天井以下なら、呼び出しの
 *   入れ物に `largeFile` を書いて通す（応答に書くのは `tools/index.ts`）。承諾はその呼び出し
 *   だけのもので、サーバーは覚えない
 * - `allowLargeFile: true` でも天井を超えるなら `OVER_CEILING` で断る
 * - `allowLargeFile` が無ければ、`allow_large_file` を案内して断る
 *
 * `store` は、呼び出しの入れ物を作ったときに取っておいた読み口が渡す（文字の抽出の部品の
 * 求めは、呼び出しの文脈の外から届くことがあるため）。
 */
function enforceFileSizeLimit(
  sizeBytes: number,
  options: { before?: NextAction; store?: CallStore } = {},
): void {
  const limit = maxFileSizeBytes();
  if (sizeBytes <= limit) return;
  const store = options.store ?? sharedReads.getStore();
  const ceiling = fileSizeCeilingBytes();
  if (store?.tool?.args.allowLargeFile !== true) {
    throw fileTooLargeError({
      subject: 'The file',
      sizeBytes,
      limitBytes: limit,
      envVar: MAX_FILE_SIZE_ENV,
      before: options.before,
      ceilingBytes: ceiling,
    });
  }
  if (sizeBytes > ceiling) {
    throw overCeilingError({
      sizeBytes,
      limitBytes: limit,
      ceilingBytes: ceiling,
      ceilingEnvVar: MAX_FILE_SIZE_CEILING_ENV,
      before: options.before,
    });
  }
  // compare_structure は 2 つのファイルに 1 つの承諾を当てる。大きいほうを書く
  if (!store.largeFile || store.largeFile.sizeBytes < sizeBytes) {
    store.largeFile = { sizeBytes, limitBytes: limit, ceilingBytes: ceiling, consent: 'argument' };
  }
}

/**
 * 1 回のツールの呼び出しの中で読んだファイル（パス → バイト列）。#61
 *
 * 0.24.0 まで、`recover-service` は呼ばれるたびにファイルを読み直していた
 * （`summarize` で 4 回、`compare_structure` で 8 回）。呼び出しの間だけ持ち、
 * 呼び出しが終わると参照が無くなって解放される。呼び出しをまたいでは持たない
 * （次の呼び出しまでにファイルが変わりうるし、大きなバイト列を抱え続けたくない）。
 */
export interface CallStore {
  /** いまのツールの名前と引数（`FILE_TOO_LARGE` の `next_actions` を組むため。SPEC-READER-COMMON-ERRORS-009） */
  tool?: { name: string; args: Record<string, unknown> };
  /** パス → ファイル全体（#61） */
  reads: Map<string, Promise<Uint8Array<ArrayBuffer>>>;
  /** パス → 範囲ごとに読む読み口（#59 の段階 4。`services/file-byte-source.ts`） */
  sources: Map<string, Promise<unknown>>;
  /** 基準を超えるファイルを `allowLargeFile: true` で読んだこと（SPEC-READER-COMMON-ERRORS-014） */
  largeFile?: LargeFileConsent;
  /** 呼び出しが終わったときに行う後始末（開いたファイルを閉じる） */
  cleanups: Array<() => Promise<void>>;
}

const sharedReads = new AsyncLocalStorage<CallStore>();

/** いまのツールの呼び出しの入れ物。呼び出しの外では `undefined`。 */
export function callStore(): CallStore | undefined {
  return sharedReads.getStore();
}

/**
 * `run` の間、`readPdfFileShared` が同じパスのファイルを 1 回だけ読むようにする。
 * ツールのハンドラを 1 回の呼び出しごとに包む（`tools/index.ts`）。
 *
 * `run` が終わったら（成功しても失敗しても）、呼び出しの中で開いた読み口を閉じる。
 */
export function withSharedReads<T>(
  run: () => T,
  tool?: { name: string; args: Record<string, unknown> },
): T {
  const store: CallStore = { tool, reads: new Map(), sources: new Map(), cleanups: [] };
  return sharedReads.run(store, () => {
    const cleanup = async () => {
      await Promise.all(store.cleanups.splice(0).map((c) => c()));
    };
    let result: T;
    try {
      result = run();
    } catch (error) {
      void cleanup();
      throw error;
    }
    if (result instanceof Promise) {
      return result.finally(cleanup) as T;
    }
    void cleanup();
    return result;
  });
}

/**
 * `readPdfFile` と同じ検査をして読むが、`withSharedReads` の中では、同じパスに
 * 同じ配列を返す。
 *
 * 🔴 返った配列を**手放さない・書き換えない**。ほかの読み手と共有している。
 * 文字の抽出の部品は、渡された配列を呼び出し側から使えなくするので
 * （渡した後 `byteLength` が 0 になる）、こちらを渡してはいけない。`readPdfFile` を使う。
 *
 * `withSharedReads` の外（サービスを直接呼ぶテストなど）では、`readPdfFile` と同じ。
 */
export function readPdfFileShared(filePath: string): Promise<Uint8Array<ArrayBuffer>> {
  const reads = sharedReads.getStore()?.reads;
  if (!reads) return readPdfFile(filePath);
  let pending = reads.get(filePath);
  if (!pending) {
    pending = readPdfFile(filePath);
    reads.set(filePath, pending);
  }
  return pending;
}

/**
 * Get file size without reading the whole file.
 */
export async function getFileSize(filePath: string): Promise<number> {
  const fileStats = await stat(filePath);
  return fileStats.size;
}

/**
 * Parse a page range string like "1-5" or "3" into an array of 1-based page numbers.
 * Returns null if no range specified (meaning "all pages").
 */
export function parsePageRange(pages: string | undefined, totalPages: number): number[] | null {
  if (!pages) return null;

  const result: number[] = [];
  const parts = pages.split(',');

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) {
        throw new PdfReaderError(
          `Invalid page range: "${trimmed}"`,
          'INVALID_PAGE_RANGE',
          'Use format like "1-5", "3", or "1,3,5-7".',
        );
      }
      if (start < 1 || end > totalPages) {
        throw new PdfReaderError(
          `Page range "${trimmed}" is out of bounds (document has ${totalPages} pages)`,
          'INVALID_PAGE_RANGE',
          `Specify pages between 1 and ${totalPages}.`,
        );
      }
      for (let i = start; i <= end; i++) {
        result.push(i);
      }
    } else {
      const pageNum = parseInt(trimmed, 10);
      if (Number.isNaN(pageNum) || pageNum < 1 || pageNum > totalPages) {
        throw new PdfReaderError(
          `Invalid page number: ${trimmed} (document has ${totalPages} pages)`,
          'INVALID_PAGE_NUMBER',
          `Specify a page between 1 and ${totalPages}.`,
        );
      }
      result.push(pageNum);
    }
  }

  return [...new Set(result)].sort((a, b) => a - b);
}

/**
 * Resolve page numbers from a page range string.
 * If no range is specified, returns all pages [1..totalPages].
 */
export function resolvePageNumbers(pages: string | undefined, totalPages: number): number[] {
  return parsePageRange(pages, totalPages) ?? Array.from({ length: totalPages }, (_, i) => i + 1);
}
