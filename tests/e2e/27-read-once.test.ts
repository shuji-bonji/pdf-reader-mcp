/**
 * 27 - 1 回の呼び出しでファイルを読む回数と、複製を作らないこと（#61）
 *
 * 0.24.0 まで、`summarize` はファイルを 5 回、`compare_structure` は 10 回読み、
 * 読むたびに複製を作っていた。メモリーがファイルの大きさの 2〜5 倍になる。
 * 大きな文書はリポジトリに入れられないので、メモリーではなく「読む回数」を数える。
 *
 * 数え方: `node:fs/promises` の `readFile` を、数えてから本物を呼ぶものに差し替える。
 */

import { readFileSync } from 'node:fs';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const reads: string[] = [];

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>();
  const readFile = ((path: unknown, ...rest: unknown[]) => {
    if (typeof path === 'string' && path.endsWith('.pdf')) reads.push(path);
    return (original.readFile as (...args: unknown[]) => unknown)(path, ...rest);
  }) as typeof original.readFile;
  return { ...original, readFile, default: { ...original, readFile } };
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
});

afterAll(async () => {
  await client?.close();
});

describe('27 - 1 回の呼び出しでファイルを読む回数（#61）', () => {
  const p = FIXTURES.tagged;

  /**
   * 文字の抽出の部品は、渡したバイト列を呼び出し側から使えなくするので、自分の分を
   * 1 回読む。ほかの読み口（recover-service）は、何度呼ばれても合わせて 1 回。
   * 両方を通るツールは 2 回、片方だけなら 1 回。
   */
  const expected: Array<[string, Record<string, unknown>, number]> = [
    ['get_page_count', { file_path: p }, 1],
    ['read_images', { file_path: p }, 1],
    ['inspect_annotations', { file_path: p }, 1],
    ['render_page', { file_path: p, pages: '1' }, 1],
    ['inspect_structure', { file_path: p }, 1],
    ['inspect_catalog', { file_path: p }, 1],
    ['inspect_tags', { file_path: p }, 1],
    ['inspect_fonts', { file_path: p }, 1],
    ['inspect_signatures', { file_path: p }, 1],
    ['locate_objects', { file_path: p, object_numbers: [1] }, 1],
    ['extract_tables', { file_path: p }, 2],
    ['get_metadata', { file_path: p }, 2],
    ['read_text', { file_path: p }, 2],
    ['search_text', { file_path: p, query: 'a' }, 2],
    ['extract_structured_text', { file_path: p }, 2],
    ['summarize', { file_path: p }, 2],
  ];

  for (const [name, args, count] of expected) {
    it(`${name} はファイルを ${count} 回読む`, async () => {
      const res = await call(name, args);
      expect(res.isError, res.text).toBe(false);
      expect(reads).toHaveLength(count);
    });
  }

  it('compare_structure は、2 つのファイルをそれぞれ 2 回読む', async () => {
    const other = FIXTURES.simple;
    const res = await call('compare_structure', { file_path_1: p, file_path_2: other });
    expect(res.isError, res.text).toBe(false);
    expect(reads.filter((r) => r === p)).toHaveLength(2);
    expect(reads.filter((r) => r === other)).toHaveLength(2);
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
