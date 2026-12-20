/**
 * ファイルを開いたまま、文字の抽出の部品（pdfjs-dist）が求める範囲だけを読む口（#59 の段階 2b）。
 *
 * PDF は末尾の `startxref` から相互参照表を読み、要るオブジェクトのバイト位置だけを
 * 読めるように作られている（ISO 32000-2 §7.5.4・§7.5.5・§7.5.8）。部品はこの読み方を
 * 持っていて、範囲を求めてくる。ここはその求めに、開いたファイルから答える。
 *
 * 実測（2026-12-05。53.5 MiB・3,700 ページの文書の 1,500 ページ目の文字）: ファイル全体を
 * 読むと 53.5 MiB、ここを通すと 0.7 MiB。全ページを読むときは読む量は同じで、範囲の
 * 求めが 600 回ほどになって 1.5〜2 秒遅い。全ページを回る呼び出しは、これまでどおり
 * ファイル全体を読む（`loadDocument` の `readsEveryPage`）。
 *
 * 🔴 部品にファイルのパスを渡せば部品自身が範囲読みをするが、使わない。部品はファイルの
 * 大きさを `lstat` で取るので、シンボリックリンクではリンク自身の大きさを読み、
 * 範囲を誤る。ここでは開いたファイルの記述子から `fstat` で取る。開いた後でファイルが
 * 置き換えられても、開いたファイルを読み続ける。
 *
 * 相互参照表が壊れている文書では、部品が組み直しのためにファイル全体を順に求めてくる
 * （ISO 32000-2 Annex C.4）。その場合も、ここは求められた範囲を読むだけで、結果として
 * 全体を読むことになる。
 */

import { type FileHandle, open } from 'node:fs/promises';
import { PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { maxFileSizeBytes } from '../constants.js';
import { fileChangedError } from '../utils/error-handler.js';
import { assertWithinFileSizeLimit, callStore } from '../utils/pdf-helpers.js';

/** 1 回の求めで読む大きさ。16 KiB〜1 MiB で時間は変わらなかった（2026-12-05 実測）。 */
export const RANGE_CHUNK_SIZE = 64 * 1024;

/**
 * 部品へ範囲を渡す口。読み終える（文書を `destroy` する）とファイルを閉じる。
 *
 * 読み取りに失敗したら、部品には何も渡さず `failure` に例外を残し、`onFailure` を呼ぶ。
 * 部品には失敗を伝える口が無く、渡さなければ待ち続けるので、呼び出し側は
 * `onFailure` で読み込みを止める（`loadDocument` を参照）。
 */
export class FileRangeTransport extends PDFDataRangeTransport {
  failure: Error | null = null;
  onFailure: ((error: Error) => void) | null = null;
  /**
   * 文書を開いている間か。開く間に求められた量の合計に、大きさの上限を当てる
   * （SPEC-READER-COMMON-ERRORS-009 の 3）。部品は相互参照表が使えないと、開く途中で
   * まだ読んでいない塊をすべて求め（ISO 32000-2 Annex C.4 の組み直し）、受け取った範囲を
   * 文書を閉じるまで持つ。開いた後（ページを読む間）は数えない。`loadDocument` が下ろす。
   */
  opening = true;
  /** 開く間に求められたバイト数の合計 */
  requestedWhileOpening = 0;
  private closed = false;

  constructor(
    private readonly handle: FileHandle,
    private readonly size: number,
    private readonly path: string,
    private readonly mtimeMs: number,
    /** 作った呼び出しの入れ物（`allowLargeFile` の承諾を見るため。SPEC-READER-COMMON-ERRORS-014） */
    private readonly store = callStore(),
  ) {
    super(size, null);
  }

  override requestDataRange(begin: number, end: number): void {
    if (this.closed) return;
    if (this.opening) {
      this.requestedWhileOpening += end - begin;
      if (this.requestedWhileOpening > maxFileSizeBytes()) {
        try {
          assertWithinFileSizeLimit(this.size, this.store);
        } catch (error) {
          // 部品の求めの中から同期に文書を止めると、部品が止まったまま戻らない（2026-12-05
          // 実測）。FILE_CHANGED と同じく、求めから戻った後で止める
          setImmediate(() => this.fail(error as Error));
          return;
        }
      }
    }
    const chunk = new Uint8Array(end - begin);
    // SPEC-READER-COMMON-ERRORS-010: 読む前に、開いたときから書き換わっていないかを見る
    this.handle
      .stat()
      .then((stats) => {
        const changed = describeChange(this.size, this.mtimeMs, stats.size, stats.mtimeMs);
        if (changed) throw fileChangedError(this.path, changed);
        return this.handle.read(chunk, 0, chunk.length, begin);
      })
      .then(
        ({ bytesRead }) => {
          if (this.closed) return;
          if (bytesRead < chunk.length) {
            this.fail(
              fileChangedError(
                this.path,
                `asked for ${chunk.length} bytes at offset ${begin}, got ${bytesRead}`,
              ),
            );
            return;
          }
          this.onDataRange(begin, chunk);
        },
        (error: unknown) => {
          if (!this.closed) this.fail(error instanceof Error ? error : new Error(String(error)));
        },
      );
  }

  /** 部品が文書を閉じるとき（`destroy`）に呼ぶ。 */
  override abort(): void {
    void this.close();
  }

  /** ファイルを閉じる。何度呼んでもよい。 */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.handle.close().catch(() => undefined);
  }

  private fail(error: Error): void {
    this.failure ??= error;
    this.onFailure?.(error);
  }
}

/**
 * ファイルを開き、通常のファイルであることと大きさの上限を確かめて、開いたファイルと
 * 大きさを返す。文字の抽出の部品へ範囲を渡す口（`openFileRange`）と、描画の部品へ
 * 範囲を渡す口（`page-renderer.ts`。#59 の段階 3）が使う。
 *
 * 大きさの上限（`PDF_READER_MAX_FILE_SIZE_MB`）は、ここでは当てない。範囲だけを読む読みの
 * メモリーはファイルの大きさで変わらない（#59 の段階 5・案 C。SPEC-READER-COMMON-ERRORS-009）。
 * 相互参照表を組み直すために全体を読むときだけ、読み口の側で当てる。
 * パスの検査は呼び出し側（`validatePdfPath`）が済ませている前提。
 * 失敗したときはファイルを閉じてから投げる。成功したときに閉じるのは呼び出し側。
 *
 * `beforeSizeLimit` は、開いたファイルの大きさを渡して呼ぶ。投げれば開いたファイルを閉じて
 * それを返す。`render_page` が、描画の部品が扱えない大きさを断るのに使う
 * （SPEC-READER-RENDER-PAGE-004）。
 */
export async function openPdfFile(
  filePath: string,
  options: { beforeSizeLimit?: (size: number) => void } = {},
): Promise<{ handle: FileHandle; size: number; mtimeMs: number }> {
  const handle = await open(filePath, 'r');
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) {
      // ファイル全体を読む口（readFile）と同じ分類になるように、同じ形の例外にする
      throw Object.assign(new Error(`EISDIR: illegal operation on a directory, read`), {
        code: 'EISDIR',
        path: filePath,
      });
    }
    options.beforeSizeLimit?.(stats.size);
    return { handle, size: stats.size, mtimeMs: stats.mtimeMs };
  } catch (error) {
    await handle.close().catch(() => undefined);
    throw error;
  }
}

/** ファイルを開き、大きさを確かめて、文字の抽出の部品へ範囲を渡す口を返す。 */
export async function openFileRange(filePath: string): Promise<FileRangeTransport> {
  const { handle, size, mtimeMs } = await openPdfFile(filePath);
  return new FileRangeTransport(handle, size, filePath, mtimeMs);
}

/**
 * 開いたときの大きさと更新時刻（`fstat`）と、いまの値を比べ、変わっていれば何が
 * 変わったかを返す（SPEC-READER-COMMON-ERRORS-010）。変わっていなければ `null`。
 */
export function describeChange(
  size: number,
  mtimeMs: number,
  nowSize: number,
  nowMtimeMs: number,
): string | null {
  if (nowSize !== size) return `size was ${size} bytes when opened and is ${nowSize} now`;
  if (nowMtimeMs !== mtimeMs) {
    return `modification time was ${new Date(mtimeMs).toISOString()} when opened and is ${new Date(nowMtimeMs).toISOString()} now`;
  }
  return null;
}
