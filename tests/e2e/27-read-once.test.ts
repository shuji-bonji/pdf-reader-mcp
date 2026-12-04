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

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** ファイル全体を読んだパス */
const reads: string[] = [];
/** 範囲ごとに読むために開いたパス・読んだバイト数・閉じた数 */
const ranged = { opened: [] as string[], bytes: 0, closed: 0 };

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
   * 部品が使えなくするので自分の分を読む。ほかの読み口（recover-service）は、何度
   * 呼ばれても合わせて 1 回（#61）。
   *
   * [ツール, 引数, ファイル全体を読む回数, 範囲ごとに読むために開く回数]
   */
  const expected: Array<[string, Record<string, unknown>, number, number]> = [
    ['get_page_count', { file_path: p }, 0, 1],
    ['read_images', { file_path: p }, 1, 0],
    ['read_images', { file_path: p, pages: '1' }, 0, 1],
    ['inspect_annotations', { file_path: p }, 1, 0],
    ['inspect_annotations', { file_path: p, pages: '1' }, 0, 1],
    ['render_page', { file_path: p, pages: '1' }, 1, 0],
    // 範囲の 1 回は、ヘッダーの版（§7.5.2）を読むために先頭の数バイトだけを読む分
    ['inspect_structure', { file_path: p }, 1, 1],
    ['inspect_catalog', { file_path: p }, 1, 0],
    ['inspect_tags', { file_path: p }, 1, 0],
    ['inspect_fonts', { file_path: p }, 1, 0],
    ['inspect_signatures', { file_path: p }, 1, 0],
    ['locate_objects', { file_path: p, object_numbers: [1] }, 1, 0],
    ['extract_tables', { file_path: p }, 2, 0],
    ['get_metadata', { file_path: p }, 1, 1],
    ['read_text', { file_path: p }, 2, 0],
    ['read_text', { file_path: p, pages: '1' }, 1, 1],
    ['search_text', { file_path: p, query: 'a' }, 2, 0],
    ['search_text', { file_path: p, query: 'a', pages: '1' }, 1, 1],
    ['extract_structured_text', { file_path: p }, 2, 0],
    ['summarize', { file_path: p }, 2, 0],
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

  // 範囲の 2 回は、文字の抽出の部品の分と、ヘッダーの版を読む分
  it('compare_structure は、2 つのファイルをそれぞれ全体を 1 回読み、範囲ごとに 2 回開く', async () => {
    const other = FIXTURES.simple;
    const res = await call('compare_structure', { file_path_1: p, file_path_2: other });
    expect(res.isError, res.text).toBe(false);
    expect(reads.filter((r) => r === p)).toHaveLength(1);
    expect(reads.filter((r) => r === other)).toHaveLength(1);
    expect(ranged.opened.filter((r) => r === p)).toHaveLength(2);
    expect(ranged.opened.filter((r) => r === other)).toHaveLength(2);
    expect(ranged.closed).toBe(4);
  });

  it('次の呼び出しには持ち越さない（呼び出しごとに読み直す）', async () => {
    await call('inspect_structure', { file_path: p });
    await call('inspect_structure', { file_path: p });
    expect(reads).toHaveLength(2);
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
    const res = await call('get_page_count', { file_path: padded });
    expect(res.text.trim()).toBe('1');
    expect(reads).toHaveLength(0);
    expect(ranged.bytes).toBeGreaterThan(0);
    expect(ranged.bytes).toBeLessThan(1024 * 1024);
  });

  it('pages を受け取った read_text は、範囲ごとに読んでも全体を読んだときと同じ文字を返す', async () => {
    const some = await call('read_text', {
      file_path: padded,
      pages: '1',
      response_format: 'json',
    });
    const textBytes = ranged.bytes;
    const every = await call('read_text', { file_path: padded, response_format: 'json' });
    expect(some.isError, some.text).toBe(false);
    expect(some.text).toContain('Hello range reading');
    expect(JSON.parse(some.text).pages).toEqual(JSON.parse(every.text).pages);
    expect(textBytes).toBeLessThan(1024 * 1024);
    // 対照: pages を受け取らなければ全体を読む
    expect(reads.filter((r) => r === padded).length).toBeGreaterThan(0);
    expect(size).toBeGreaterThan(8 * 1024 * 1024);
  });

  it('範囲ごとに読むときも、大きさの上限を当てる', async () => {
    const saved = process.env.PDF_READER_MAX_FILE_SIZE_MB;
    process.env.PDF_READER_MAX_FILE_SIZE_MB = '1';
    try {
      const res = await call('get_page_count', { file_path: padded });
      expect(res.isError).toBe(true);
      expect(JSON.parse(res.text).code).toBe('FILE_TOO_LARGE');
      // 上限を超えたファイルは、開いても読まずに閉じる
      expect(ranged.bytes).toBe(0);
      expect(ranged.closed).toBe(ranged.opened.length);
    } finally {
      if (saved === undefined) delete process.env.PDF_READER_MAX_FILE_SIZE_MB;
      else process.env.PDF_READER_MAX_FILE_SIZE_MB = saved;
    }
  });
});
