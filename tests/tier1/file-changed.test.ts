/**
 * SPEC-READER-COMMON-ERRORS-010 読んでいる途中でファイルが書き換わったら FILE_CHANGED で返す。
 *
 * 範囲ごとに読む 3 つの口（normativepdf と recover の読み口 `FileByteSource`・文字の抽出の
 * 部品へ渡す口 `FileRangeTransport`・描画の worker）は、開いたときの大きさと更新時刻を
 * 記録し、読む前に比べる（#59 の段階 4）。
 *
 * 描画の worker は、開いてから読むまでの間に書き換える場面を外から作れない。そこで
 * `openPdfFile` が返す更新時刻を 1 秒ずらし、「開いた後で書き換わった」ときと同じ食い違いを
 * worker に見せる。
 */

import { mkdtempSync, readFileSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDocument } from '@normativepdf/recover';
import { afterEach, describe, expect, it, vi } from 'vitest';

let shiftMtime = false;
vi.mock('../../src/services/pdf-file-source.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/services/pdf-file-source.js')>();
  return {
    ...original,
    openPdfFile: async (...args: Parameters<typeof original.openPdfFile>) => {
      const opened = await original.openPdfFile(...args);
      return shiftMtime ? { ...opened, mtimeMs: opened.mtimeMs - 1000 } : opened;
    },
  };
});

const { openFileByteSource } = await import('../../src/services/file-byte-source.js');
const { openFileRange } = await import('../../src/services/pdf-file-source.js');
const { renderPages, rendererAvailable } = await import('../../src/services/page-renderer.js');
const { handleStructuredError } = await import('../../src/utils/error-handler.js');
const { FIXTURES } = await import('../e2e/setup.js');
const canRender = await rendererAvailable();

afterEach(() => {
  shiftMtime = false;
});

/** 3 つの塊（64 KiB × 3 より少し大きい）を持つ、中身は問わないファイル */
function scratch(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'file-changed-')), 'scratch.pdf');
  writeFileSync(path, Buffer.alloc(3 * 65_536 + 100, 0x41));
  return path;
}

function expectFileChanged(error: unknown, path: string) {
  const body = handleStructuredError(error);
  expect(body.code).toBe('INVALID_ARGUMENT');
  expect(body.retryable).toBe(true);
  expect(body.detail?.reason).toBe('FILE_CHANGED');
  expect(body.detail?.path).toBe(path);
  expect(body.error).toContain(path);
}

function caught(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('did not throw');
}

describe('SPEC-READER-COMMON-ERRORS-010 読んでいる途中でファイルが書き換わったら FILE_CHANGED で返す', () => {
  it('SPEC-READER-COMMON-ERRORS-010 開いた後で中身が書き換わったら FILE_CHANGED', async () => {
    const path = scratch();
    const source = await openFileByteSource(path);
    try {
      expect(source.read(0, 10)[0]).toBe(0x41);
      // 長さを変えずに中身を書き換え、更新時刻を確実に変える
      writeFileSync(path, Buffer.alloc(3 * 65_536 + 100, 0x42));
      const later = new Date(Date.now() + 60_000);
      utimesSync(path, later, later);
      expectFileChanged(
        caught(() => source.read(2 * 65_536, 2 * 65_536 + 10)),
        path,
      );
    } finally {
      await source.close();
    }
  });

  it('SPEC-READER-COMMON-ERRORS-010 開いた後で短くなったら FILE_CHANGED', async () => {
    const path = scratch();
    const source = await openFileByteSource(path);
    try {
      truncateSync(path, 70_000);
      expectFileChanged(
        caught(() => source.read(3 * 65_536, 3 * 65_536 + 10)),
        path,
      );
    } finally {
      await source.close();
    }
  });

  it('SPEC-READER-COMMON-ERRORS-010 文字の抽出の部品へ渡す口でも同じ', async () => {
    const path = scratch();
    const transport = await openFileRange(path);
    try {
      const failed = new Promise<Error>((resolve) => {
        transport.onFailure = resolve;
      });
      const later = new Date(Date.now() + 60_000);
      utimesSync(path, later, later);
      transport.requestDataRange(0, 65_536);
      expectFileChanged(await failed, path);
    } finally {
      await transport.close();
    }
  });

  it.skipIf(!canRender)('SPEC-READER-COMMON-ERRORS-010 描画の口でも同じ', async () => {
    shiftMtime = true;
    const error = await renderPages(FIXTURES.simple, '1').then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).not.toBeNull();
    expectFileChanged(error, FIXTURES.simple);
  });

  it('SPEC-READER-COMMON-ERRORS-010 書き換わらなければ答えは変わらない', async () => {
    for (const path of [FIXTURES.tagged, FIXTURES.simple, FIXTURES.encryptedActualText]) {
      const source = await openFileByteSource(path);
      try {
        const fromSource = await openDocument(source);
        const fromBytes = await openDocument(new Uint8Array(readFileSync(path)));
        expect({ ...fromSource.scope, encryptDict: null }).toEqual({
          ...fromBytes.scope,
          encryptDict: null,
        });
        expect([...fromSource.doc.xref.entries()]).toEqual([...fromBytes.doc.xref.entries()]);
        expect(await fromSource.doc.getCatalog().catch(String)).toEqual(
          await fromBytes.doc.getCatalog().catch(String),
        );
      } finally {
        await source.close();
      }
    }
  });
});
