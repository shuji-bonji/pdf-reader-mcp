/**
 * 27 - 1 回の呼び出しでファイルを読む回数と、複製を作らないこと（#61）、
 * 要る範囲だけを読むこと（#59 の段階 2b）
 *
 * 0.24.0 まで、`summarize` はファイルを 5 回、`compare_structure` は 10 回読み、
 * 読むたびに複製を作っていた。メモリーがファイルの大きさの 2〜5 倍になる。
 * 大きな文書はリポジトリに入れられないので、メモリーではなく「読む回数」と
 * 「読んだバイト数」を数える。
 *
 * 数え方: `node:fs/promises` の `readFile`（ファイル全体を読む）と、`open` で開いた
 * ファイルの `read`（範囲を読む）・`close` を、数えてから本物を呼ぶものに差し替える。
 */

import { mkdtempSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeSparsePdf } from './sparse-pdf.js';

/** ファイル全体を読んだパス */
const reads: string[] = [];
/** 範囲ごとに読むために開いたパス・読んだバイト数・閉じた数 */
const ranged = { opened: [] as string[], bytes: 0, closed: 0 };
/** 範囲ごとに読むために開いた PDF の記述子（同期の `readSync` で読む口を数えるため） */
const openedFds = new Set<number>();

// normativepdf と recover の読み口（`FileByteSource`。#59 の段階 4）は、解析が同期なので
// `readSync` で読む。開いた PDF の記述子への `readSync` も数える。
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  const readSync = ((fd: number, ...rest: unknown[]) => {
    const n = (original.readSync as (...args: unknown[]) => number)(fd, ...rest);
    if (openedFds.has(fd)) ranged.bytes += n;
    return n;
  }) as typeof original.readSync;
  return { ...original, readSync, default: { ...original, readSync } };
});

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>();
  const readFile = ((path: unknown, ...rest: unknown[]) => {
    if (typeof path === 'string' && path.endsWith('.pdf')) reads.push(path);
    return (original.readFile as (...args: unknown[]) => unknown)(path, ...rest);
  }) as typeof original.readFile;
  const open = (async (path: unknown, ...rest: unknown[]) => {
    const handle = await (
      original.open as (...args: unknown[]) => Promise<import('node:fs/promises').FileHandle>
    )(path, ...rest);
    if (typeof path !== 'string' || !path.endsWith('.pdf')) return handle;
    ranged.opened.push(path);
    openedFds.add(handle.fd);
    const read = handle.read.bind(handle);
    const close = handle.close.bind(handle);
    return Object.assign(Object.create(handle), {
      stat: handle.stat.bind(handle),
      read: async (...args: Parameters<typeof read>) => {
        const result = await read(...args);
        ranged.bytes += result.bytesRead;
        return result;
      },
      close: async () => {
        ranged.closed++;
        return close();
      },
    });
  }) as typeof original.open;
  return { ...original, readFile, open, default: { ...original, readFile, open } };
});

const { registerAllTools } = await import('../../src/tools/index.js');
const { readPdfFile, readPdfFileShared, withSharedReads } = await import(
  '../../src/utils/pdf-helpers.js'
);
const { loadDocument } = await import('../../src/services/pdfjs-service.js');
const { renderPages, MAX_RENDERER_FILE_BYTES } = await import(
  '../../src/services/page-renderer.js'
);
const { handleStructuredError } = await import('../../src/utils/error-handler.js');
const { FIXTURES } = await import('./setup.js');

let client: Client;

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  return {
    isError: result.isError === true,
    text: result.content.find((c) => c.type === 'text')?.text ?? '',
  };
}

beforeAll(async () => {
  const server = new McpServer({ name: 'read-once-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'read-once-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

beforeEach(() => {
  reads.length = 0;
  ranged.opened.length = 0;
  ranged.bytes = 0;
  ranged.closed = 0;
});

afterAll(async () => {
  await client?.close();
});

describe('27 - 1 回の呼び出しでファイルを読む回数（#61）', () => {
  const p = FIXTURES.tagged;

  /**
   * 文字の抽出の部品は、`pages` を受け取らない（全ページを回る）ときだけファイル全体を
   * 読み、ほかは要る範囲だけを読む（#59 の段階 2b）。全体を読むときは、渡したバイト列を
   * 部品が使えなくするので自分の分を読む。normativepdf と recover の読み口
   * （recover-service）は、0.28.0 から範囲ごとに読み（#59 の段階 4）、何度呼ばれても
   * 1 回の呼び出しの中で開くのは 1 回。
   *
   * [ツール, 引数, ファイル全体を読む回数, 範囲ごとに読むために開く回数]
   */
  const expected: Array<[string, Record<string, unknown>, number, number]> = [
    ['get_page_count', { filePath: p }, 0, 1],
    // 切れたファイルを読んだことを書くために、recover の読み口を 1 回開く
    // （SPEC-READER-COMMON-ERRORS-022・023。相互参照表とファイルの末尾の範囲だけを読む）
    ['read_images', { filePath: p }, 1, 1],
    ['read_images', { filePath: p, pages: '1' }, 0, 2],
    // 注釈の一覧は pdfjs で、rect はファイルの /Rect を recover の読み口で読む（#107）。
    // pdfjs に渡したバイト列は使えなくなるので、/Rect のために範囲ごとの読み口を 1 回開く
    ['inspect_annotations', { filePath: p }, 1, 1],
    ['inspect_annotations', { filePath: p, pages: '1' }, 0, 2],
    // 描画の部品は、開いたファイルから要る範囲だけを読む（#59 の段階 3）。
    // 読むのは worker なので、ここで数える `read` には現れない（読んだ量は下の節で確かめる）
    // 2 回目は、切れたファイルを読んだことを書くための recover の読み口（同上）
    ['render_page', { filePath: p, pages: '1' }, 0, 2],
    // 範囲の 1 回は、ヘッダーの版（§7.5.2）を読むために先頭の数バイトだけを読む分
    ['inspect_structure', { filePath: p }, 0, 2],
    ['inspect_catalog', { filePath: p }, 0, 1],
    ['inspect_tags', { filePath: p }, 0, 1],
    ['inspect_fonts', { filePath: p }, 0, 1],
    ['inspect_signatures', { filePath: p }, 0, 1],
    ['locate_objects', { filePath: p, objectNumbers: [1] }, 0, 1],
    ['extract_tables', { filePath: p }, 1, 1],
    ['get_metadata', { filePath: p }, 0, 2],
    ['read_text', { filePath: p }, 1, 1],
    ['read_text', { filePath: p, pages: '1' }, 0, 2],
    ['search_text', { filePath: p, query: 'a' }, 1, 1],
    ['search_text', { filePath: p, query: 'a', pages: '1' }, 0, 2],
    ['extract_structured_text', { filePath: p }, 1, 1],
    ['summarize', { filePath: p }, 1, 1],
  ];

  for (const [name, args, whole, range] of expected) {
    const label = 'pages' in args ? `${name}（pages あり）` : name;
    it(`${label} はファイル全体を ${whole} 回読み、範囲ごとに読むために ${range} 回開く`, async () => {
      const res = await call(name, args);
      expect(res.isError, res.text).toBe(false);
      expect(reads).toHaveLength(whole);
      expect(ranged.opened).toHaveLength(range);
      // 開いたファイルは、呼び出しが終わるまでに閉じている
      expect(ranged.closed).toBe(range);
    });
  }

  // 範囲の 3 回は、文字の抽出の部品の分と、ヘッダーの版を読む分と、recover の読み口の分
  it('compare_structure は、2 つのファイルをそれぞれ全体を読まず、範囲ごとに 3 回開く', async () => {
    const other = FIXTURES.simple;
    const res = await call('compare_structure', { filePath1: p, filePath2: other });
    expect(res.isError, res.text).toBe(false);
    expect(reads.filter((r) => r === p)).toHaveLength(0);
    expect(reads.filter((r) => r === other)).toHaveLength(0);
    expect(ranged.opened.filter((r) => r === p)).toHaveLength(3);
    expect(ranged.opened.filter((r) => r === other)).toHaveLength(3);
    expect(ranged.closed).toBe(6);
  });

  it('次の呼び出しには持ち越さない（呼び出しごとに開き直し、閉じる）', async () => {
    await call('inspect_structure', { filePath: p });
    await call('inspect_structure', { filePath: p });
    expect(reads).toHaveLength(0);
    expect(ranged.opened).toHaveLength(4);
    expect(ranged.closed).toBe(4);
  });
});

describe('27 - 読んだバイト列（#61）', () => {
  const p = FIXTURES.tagged;

  it('readPdfFile は、ファイルと同じ内容を、裏の領域を丸ごと持つ配列で返す', async () => {
    const bytes = await readPdfFile(p);
    expect(Buffer.compare(Buffer.from(bytes), readFileSync(p))).toBe(0);
    expect(bytes.byteOffset).toBe(0);
    expect(bytes.buffer.byteLength).toBe(bytes.byteLength);
  });

  it('readPdfFile は呼ぶたびに別の配列を返す（受け取った側が手放してよい）', async () => {
    const [a, b] = await withSharedReads(() => Promise.all([readPdfFile(p), readPdfFile(p)]));
    expect(a).not.toBe(b);
    expect(a.buffer).not.toBe(b.buffer);
  });

  it('readPdfFileShared は、同じ呼び出しの中では同じ配列を返し、外では共有しない', async () => {
    const [a, b] = await withSharedReads(() =>
      Promise.all([readPdfFileShared(p), readPdfFileShared(p)]),
    );
    expect(a).toBe(b);
    const outside = await readPdfFileShared(p);
    expect(outside).not.toBe(a);
    const next = await withSharedReads(() => readPdfFileShared(p));
    expect(next).not.toBe(a);
  });

  it('文字の抽出の部品が文書を開いても、共有しているバイト列は使えるまま', async () => {
    await withSharedReads(async () => {
      const shared = await readPdfFileShared(p);
      const doc = await loadDocument(p);
      try {
        expect(doc.numPages).toBeGreaterThan(0);
        // 部品は、渡された配列を呼び出し側から使えなくする。共有の配列を渡していたら 0 になる
        expect(shared.byteLength).toBe(readFileSync(p).length);
      } finally {
        await doc.destroy();
      }
    });
  });
});

describe('27 - 要る範囲だけを読む（#59 の段階 2b）', () => {
  /** 1 ページの文書の前に、どこからも参照されない `padding` バイトのストリームを置く */
  function paddedPdf(padding: number): Buffer {
    const parts: Buffer[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (chunk: Buffer | string) => {
      const b = typeof chunk === 'string' ? Buffer.from(chunk, 'latin1') : chunk;
      parts.push(b);
      length += b.length;
    };
    const object = (n: number, body: Buffer | string) => {
      offsets[n] = length;
      push(`${n} 0 obj\n`);
      push(body);
      push('\nendobj\n');
    };
    const content = 'BT /F1 12 Tf 72 720 Td (Hello range reading) Tj ET';
    push('%PDF-1.7\n');
    object(
      1,
      Buffer.concat([
        Buffer.from(`<< /Length ${padding} >>\nstream\n`, 'latin1'),
        Buffer.alloc(padding, 0x20),
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
    object(2, '<< /Type /Catalog /Pages 3 0 R >>');
    object(3, '<< /Type /Pages /Kids [4 0 R] /Count 1 >>');
    object(
      4,
      '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Contents 5 0 R ' +
        '/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>',
    );
    object(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const xref = length;
    push('xref\n0 6\n0000000000 65535 f \n');
    for (let n = 1; n <= 5; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
    push(`trailer\n<< /Size 6 /Root 2 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return Buffer.concat(parts);
  }

  let padded = '';
  let size = 0;
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'range-read-'));
    padded = join(dir, 'padded-8mib.pdf');
    const bytes = paddedPdf(8 * 1024 * 1024);
    writeFileSync(padded, bytes);
    size = bytes.length;
  });

  it('get_page_count は、8 MiB の文書の 1 MiB 未満しか読まない', async () => {
    const res = await call('get_page_count', { filePath: padded });
    expect(res.text.trim()).toBe('1');
    expect(reads).toHaveLength(0);
    expect(ranged.bytes).toBeGreaterThan(0);
    expect(ranged.bytes).toBeLessThan(1024 * 1024);
  });

  // #59 の段階 4: normativepdf と recover を通るツールも、要る範囲だけを読む。
  // 🔴 inspect_structure は入れない。オブジェクトを種類ごとに数えるために全オブジェクトを
  // 解析する作りで（countObjects → enumerateObjects）、詰め物のストリームの中身も
  // 切り出すので、この文書ではほぼ全体（8.0 MiB）を読む。範囲読みの不具合ではなく、
  // ツールが求める量である（2026-12-05 実測）。
  for (const name of ['inspect_catalog', 'inspect_signatures', 'inspect_fonts', 'locate_objects']) {
    it(`${name} は、8 MiB の文書の 1 MiB 未満しか読まず、全体を読まない`, async () => {
      const args =
        name === 'locate_objects' ? { filePath: padded, objectNumbers: [2] } : { filePath: padded };
      const res = await call(name, args);
      expect(res.isError, res.text).toBe(false);
      expect(reads).toHaveLength(0);
      expect(ranged.bytes).toBeGreaterThan(0);
      expect(ranged.bytes).toBeLessThan(1024 * 1024);
      expect(ranged.closed).toBe(ranged.opened.length);
    });
  }

  it('pages を受け取った read_text は、範囲ごとに読んでも全体を読んだときと同じ文字を返す', async () => {
    const some = await call('read_text', {
      filePath: padded,
      pages: '1',
      responseFormat: 'json',
    });
    const textBytes = ranged.bytes;
    const every = await call('read_text', { filePath: padded, responseFormat: 'json' });
    expect(some.isError, some.text).toBe(false);
    expect(some.text).toContain('Hello range reading');
    expect(JSON.parse(some.text).pages).toEqual(JSON.parse(every.text).pages);
    expect(textBytes).toBeLessThan(1024 * 1024);
    // 対照: pages を受け取らなければ全体を読む
    expect(reads.filter((r) => r === padded).length).toBeGreaterThan(0);
    expect(size).toBeGreaterThan(8 * 1024 * 1024);
  });

  it('SPEC-READER-COMMON-ERRORS-009 範囲ごとに読むときは、大きさの上限を当てない', async () => {
    // 0.28.0 までは範囲ごとに読むときも上限を当て、開いても読まずに閉じていた（案 C で変更）
    const saved = process.env.PDF_READER_MAX_FILE_SIZE_MB;
    process.env.PDF_READER_MAX_FILE_SIZE_MB = '1';
    try {
      const res = await call('get_page_count', { filePath: padded });
      expect(res.isError, res.text).toBe(false);
      expect(res.text.trim()).toBe('1');
      // 8 MiB の文書の 1 MiB 未満しか読まない
      expect(reads).toHaveLength(0);
      expect(ranged.bytes).toBeLessThan(1024 * 1024);
      expect(ranged.closed).toBe(ranged.opened.length);
    } finally {
      if (saved === undefined) delete process.env.PDF_READER_MAX_FILE_SIZE_MB;
      else process.env.PDF_READER_MAX_FILE_SIZE_MB = saved;
    }
  });
});

describe('27 - 描画も要る範囲だけを読む（#59 の段階 3）', () => {
  let padded = '';
  let empty = '';

  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), 'render-range-'));
    padded = join(dir, 'padded-8mib.pdf');
    // 段階 2b の節と同じ形: どこからも参照されない 8 MiB のストリームの後ろに 1 ページ
    const content = 'BT /F1 24 Tf 72 720 Td (Hello range rendering) Tj ET';
    const head = '%PDF-1.7\n';
    const pad = 8 * 1024 * 1024;
    const objects: Buffer[] = [
      Buffer.concat([
        Buffer.from(`1 0 obj\n<< /Length ${pad} >>\nstream\n`, 'latin1'),
        Buffer.alloc(pad, 0x20),
        Buffer.from('\nendstream\nendobj\n', 'latin1'),
      ]),
      Buffer.from('2 0 obj\n<< /Type /Catalog /Pages 3 0 R >>\nendobj\n', 'latin1'),
      Buffer.from('3 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n', 'latin1'),
      Buffer.from(
        '4 0 obj\n<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Contents 5 0 R ' +
          '/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>\nendobj\n',
        'latin1',
      ),
      Buffer.from(
        `5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`,
        'latin1',
      ),
    ];
    let at = head.length;
    const offsets = objects.map((o) => {
      const here = at;
      at += o.length;
      return here;
    });
    const xref =
      'xref\n0 6\n0000000000 65535 f \n' +
      offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
      `trailer\n<< /Size 6 /Root 2 0 R >>\nstartxref\n${at}\n%%EOF\n`;
    writeFileSync(
      padded,
      Buffer.concat([Buffer.from(head, 'latin1'), ...objects, Buffer.from(xref, 'latin1')]),
    );
    empty = join(dir, 'empty.pdf');
    writeFileSync(empty, Buffer.alloc(0));
  });

  it('render_page は、8 MiB の文書の 1 ページ目を描くのに 1 MiB 未満しか読まない', async () => {
    const result = await renderPages(padded, '1', { dpi: 36 });
    expect(result.pages.map((page) => page.page)).toEqual([1]);
    expect(result.fileRead?.mode).toBe('range');
    expect(result.fileRead?.bytes).toBeGreaterThan(0);
    expect(result.fileRead?.bytes).toBeLessThan(1024 * 1024);
    // 全体を読む口は使わない。開いたファイルは、呼び出しが終わるまでに閉じている
    expect(reads).toHaveLength(0);
    expect(ranged.opened).toEqual([padded]);
    expect(ranged.closed).toBe(1);
  });

  it('範囲ごとに読んでも、ファイル全体を渡したときと同じ画像を描く', async () => {
    for (const file of [padded, FIXTURES.tagged]) {
      const byRange = await renderPages(file, '1', { dpi: 72 });
      const whole = await renderPages(file, '1', { dpi: 72, readWholeFile: true });
      expect(byRange.fileRead?.mode).toBe('range');
      expect(whole.fileRead?.mode).toBe('whole');
      expect(whole.fileRead?.bytes).toBe(readFileSync(file).length);
      expect(byRange.pages[0].dataBase64).toBe(whole.pages[0].dataBase64);
    }
  });

  it('0 バイトのファイルは、どちらの読み方でも INVALID_PDF の所見になる', async () => {
    for (const readWholeFile of [false, true]) {
      const error = await renderPages(empty, '1', { readWholeFile }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error, `readWholeFile=${readWholeFile}`).not.toBeNull();
      expect(handleStructuredError(error).code, `readWholeFile=${readWholeFile}`).toBe(
        'INVALID_PDF',
      );
    }
  });

  /** 4 GiB + 1 バイトの疎なファイル（中身は先頭の数バイトだけ。ディスクは使わない） */
  function hugeSparseFile(): string {
    const huge = join(mkdtempSync(join(tmpdir(), 'render-huge-')), 'huge.pdf');
    writeFileSync(huge, '%PDF-1.7\n');
    truncateSync(huge, MAX_RENDERER_FILE_BYTES + 1);
    return huge;
  }

  async function withSizeLimit<T>(mib: string | undefined, run: () => Promise<T>): Promise<T> {
    const saved = process.env.PDF_READER_MAX_FILE_SIZE_MB;
    if (mib === undefined) delete process.env.PDF_READER_MAX_FILE_SIZE_MB;
    else process.env.PDF_READER_MAX_FILE_SIZE_MB = mib;
    try {
      return await run();
    } finally {
      if (saved === undefined) delete process.env.PDF_READER_MAX_FILE_SIZE_MB;
      else process.env.PDF_READER_MAX_FILE_SIZE_MB = saved;
    }
  }

  it('SPEC-READER-RENDER-PAGE-004 上限を上げても 4 GiB 以上は描画の部品の限界として断る', async () => {
    const huge = hugeSparseFile();
    const res = await withSizeLimit('8192', () =>
      call('render_page', { filePath: huge, pages: '1' }),
    );
    expect(res.isError, res.text).toBe(true);
    const body = JSON.parse(res.text);
    expect(body.code).toBe('RENDERER_LIMIT_EXCEEDED');
    expect(body.retryable).toBe(false);
    expect(body.detail).toEqual({
      sizeBytes: MAX_RENDERER_FILE_BYTES + 1,
      limitBytes: 4294967295,
    });
    expect(body.error).toContain('render_page can address at most');
    expect(body.next_actions).toBeUndefined();
    // 開いたが、1 バイトも読まずに閉じている
    expect(ranged.opened).toEqual([huge]);
    expect(ranged.bytes).toBe(0);
    expect(ranged.closed).toBe(1);
  });

  it('SPEC-READER-RENDER-PAGE-004 上限を上げていなくても 4 GiB 以上は描画の部品の限界として断る', async () => {
    const huge = hugeSparseFile();
    const res = await withSizeLimit(undefined, () =>
      call('render_page', { filePath: huge, pages: '1' }),
    );
    const body = JSON.parse(res.text);
    // 🔴 0.26.0 は FILE_TOO_LARGE を返し、上限を 4096 以上にするよう案内していた。
    // 上げても次は RENDERER_LIMIT_EXCEEDED になるので、行き止まりの案内だった
    expect(body.code).toBe('RENDERER_LIMIT_EXCEEDED');
    expect(body.retryable).toBe(false);
    expect(body.next_actions).toBeUndefined();
    expect(ranged.bytes).toBe(0);
    expect(ranged.closed).toBe(ranged.opened.length);
  });

  it('SPEC-READER-RENDER-PAGE-004 4 GiB 未満なら上限を超えていても描く', async () => {
    // 上限（既定 200 MiB）を超え、4 GiB より小さい疎なファイル。0.28.0 までは
    // FILE_TOO_LARGE で断っていた（案 C で、範囲ごとに読む render_page には上限を当てない）
    const big = join(mkdtempSync(join(tmpdir(), 'render-big-')), 'big.pdf');
    writeSparsePdf(big, 256 * 1024 * 1024);
    const res = await withSizeLimit(undefined, () =>
      call('render_page', { filePath: big, pages: '1', dpi: 36 }),
    );
    expect(res.isError, res.text).toBe(false);
    expect(res.text).toContain('Pages rendered: 1');
  });

  it('SPEC-READER-COMMON-ERRORS-002 描画の部品が扱えない大きさのファイルは RENDERER_LIMIT_EXCEEDED', async () => {
    const res = await withSizeLimit('8192', () =>
      call('render_page', { filePath: hugeSparseFile(), pages: '1' }),
    );
    expect(JSON.parse(res.text).code).toBe('RENDERER_LIMIT_EXCEEDED');
  });

  it('SPEC-READER-COMMON-ERRORS-004 描画の部品の限界は再試行できない', async () => {
    const res = await withSizeLimit('8192', () =>
      call('render_page', { filePath: hugeSparseFile(), pages: '1' }),
    );
    expect(JSON.parse(res.text).retryable).toBe(false);
  });
});
