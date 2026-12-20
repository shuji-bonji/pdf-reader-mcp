/**
 * normativepdf と @normativepdf/recover に、ファイルを範囲ごとに読ませる読み口（#59 の段階 4）。
 *
 * normativepdf 0.10.0 と recover 0.2.0 は、ファイル全体の `Uint8Array` の代わりに
 * 読み口（`ByteSource`: `length`・同期の `read(start, end)`・`blockSize`）を受け取り、
 * 壊れていない文書ではヘッダー・ファイルの末尾・相互参照節・求めたオブジェクトの範囲だけを読む
 * （ISO 32000-2 R-7.5.5-1: ファイルは末尾から読むべき）。どちらも読んだ塊を保存しないので、
 * 保存はここで持つ（最近の 64 個 = 4 MiB。2026-12-05 決定）。
 *
 * 読み取りは同期（`fs.readSync`）。normativepdf のオブジェクトの解析が同期だから。
 *
 * 🔴 読んでいる途中でファイルが書き換わったら、`FILE_CHANGED` で止める
 * （SPEC-READER-COMMON-ERRORS-010）。開いたときの大きさと更新時刻を記録し、保存していない
 * 塊を読む前に `fstat` で比べる。前半と後半が別のファイルから読まれた答えを返さないため。
 *
 * ツールの 1 回の呼び出しの中でだけ開いておく（`withSharedReads` の入れ物に入れ、
 * 呼び出しが終わると閉じる）。呼び出しをまたいでは持たない。
 */

import { fstatSync, readSync } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import type { ByteSource } from 'normativepdf';
import { maxFileSizeBytes } from '../constants.js';
import { fileChangedError } from '../utils/error-handler.js';
import { assertWithinFileSizeLimit, callStore } from '../utils/pdf-helpers.js';
import { describeChange, openPdfFile, RANGE_CHUNK_SIZE } from './pdf-file-source.js';

/** 保存しておく塊の数（64 KiB × 64 = 4 MiB）。 */
export const CACHED_BLOCKS = 64;

export class FileByteSource implements ByteSource {
  readonly blockSize = RANGE_CHUNK_SIZE;
  /** 塊の番号 → 中身。Map の並び順を「最近使った順」に使う。 */
  readonly #blocks = new Map<number, Uint8Array>();
  #closed = false;
  /** 読んだ塊の数と、ファイルから読んだバイト数（測定用）。 */
  readonly reading = { blocks: 0, bytes: 0 };

  constructor(
    private readonly handle: FileHandle,
    readonly length: number,
    private readonly mtimeMs: number,
    private readonly path: string,
    /** 作った呼び出しの入れ物（`allowLargeFile` の承諾を見るため。SPEC-READER-COMMON-ERRORS-014） */
    private readonly store = callStore(),
  ) {}

  read(start: number, end: number): Uint8Array {
    const s = Math.max(0, Math.min(start, this.length));
    const e = Math.max(s, Math.min(end, this.length));
    if (e === s) return new Uint8Array(0);
    // recover は相互参照表を組み直すとき、ファイル全体を 1 回に読み、その長さの配列を作る
    // （ISO 32000-2 Annex C.4）。1 回の長さに大きさの上限を当てる（SPEC-READER-COMMON-ERRORS-009
    // の 3）。保存する塊は 64 個までなので、読んだ量の合計はメモリーを表さない
    if (e - s > maxFileSizeBytes()) assertWithinFileSizeLimit(this.length, this.store);
    const size = this.blockSize;
    const first = Math.floor(s / size);
    const last = Math.floor((e - 1) / size);
    if (first === last) {
      return this.#block(first).subarray(s - first * size, e - first * size);
    }
    const out = new Uint8Array(e - s);
    for (let i = first; i <= last; i += 1) {
      const block = this.#block(i);
      const from = Math.max(s, i * size);
      const to = Math.min(e, (i + 1) * size);
      out.set(block.subarray(from - i * size, to - i * size), from - s);
    }
    return out;
  }

  #block(index: number): Uint8Array {
    const hit = this.#blocks.get(index);
    if (hit) {
      // 最近使った塊を後ろへ
      this.#blocks.delete(index);
      this.#blocks.set(index, hit);
      return hit;
    }
    if (this.#closed) throw new Error(`The file "${this.path}" was read after it was closed.`);
    const stats = fstatSync(this.handle.fd);
    const changed = describeChange(this.length, this.mtimeMs, stats.size, stats.mtimeMs);
    if (changed) throw fileChangedError(this.path, changed);

    const start = index * this.blockSize;
    const want = Math.min(this.blockSize, this.length - start);
    const block = new Uint8Array(want);
    let got = 0;
    while (got < want) {
      const n = readSync(this.handle.fd, block, got, want - got, start + got);
      if (n === 0) break;
      got += n;
    }
    if (got < want) {
      throw fileChangedError(this.path, `asked for ${want} bytes at offset ${start}, got ${got}`);
    }
    this.reading.blocks += 1;
    this.reading.bytes += got;
    this.#blocks.set(index, block);
    if (this.#blocks.size > CACHED_BLOCKS) {
      const oldest = this.#blocks.keys().next().value;
      if (oldest !== undefined) this.#blocks.delete(oldest);
    }
    return block;
  }

  /** ファイルを閉じる。何度呼んでもよい。 */
  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    this.#blocks.clear();
    await this.handle.close().catch(() => undefined);
  }
}

/** ファイルを開いて読み口を返す。閉じるのは呼び出し側。 */
export async function openFileByteSource(filePath: string): Promise<FileByteSource> {
  const { handle, size, mtimeMs } = await openPdfFile(filePath);
  return new FileByteSource(handle, size, mtimeMs, filePath);
}

/**
 * ツールの呼び出しの中なら、そのパスの読み口を返す（同じ呼び出しの中では同じものを使い回し、
 * 呼び出しが終わると閉じる）。呼び出しの外（サービスを直接呼ぶテストなど）では `null`
 * —— 呼び出し側はファイル全体を読む。
 */
export function sharedFileByteSource(filePath: string): Promise<FileByteSource> | null {
  const store = callStore();
  if (!store) return null;
  let pending = store.sources.get(filePath) as Promise<FileByteSource> | undefined;
  if (!pending) {
    pending = openFileByteSource(filePath);
    store.sources.set(filePath, pending);
    store.cleanups.push(async () => {
      const source = await pending?.catch(() => null);
      await source?.close();
    });
  }
  return pending;
}
