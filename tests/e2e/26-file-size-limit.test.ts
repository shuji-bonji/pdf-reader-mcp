/**
 * 26 - 大きさの上限を環境変数で変える（openspec/specs/common-errors の 009・005。#56）
 *
 * 0.23.0 までは上限が 50 MiB の固定で、53.5 MiB の仕様書を 1 ページも読めなかった。
 * エラーは、このサーバーに無い `split_pdf` を案内していた。
 *
 * 50 MiB を超える PDF はリポジトリに入れられないので、上限を 1 MiB に下げ、
 * ここで組み立てた 1.2 MiB の PDF で確かめる。外の網には触れない（127.0.0.1 だけ）。
 */

import { mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { SPARSE_TEXT, writeSparsePdf } from './sparse-pdf.js';

// SPEC-READER-READ-URL-004: この file は 127.0.0.1 で待つサーバーから取得する。
// 0.34.0 から read_url は公開でないアドレスに接続しないので、そのホストを許可する。期待値は変えない
const PRIVATE_HOSTS_BEFORE = process.env.PDF_READER_PRIVATE_HOSTS;
beforeAll(() => {
  process.env.PDF_READER_PRIVATE_HOSTS = '127.0.0.1';
});
afterAll(() => {
  if (PRIVATE_HOSTS_BEFORE === undefined) delete process.env.PDF_READER_PRIVATE_HOSTS;
  else process.env.PDF_READER_PRIVATE_HOSTS = PRIVATE_HOSTS_BEFORE;
});

const FILE_ENV = 'PDF_READER_MAX_FILE_SIZE_MB';
const DOWNLOAD_ENV = 'PDF_READER_MAX_DOWNLOAD_SIZE_MB';
const MIB = 1024 * 1024;

let client: Client;
let http: Server;
let url = '';
let big = '';
let bigSize = 0;
const saved = { file: process.env[FILE_ENV], download: process.env[DOWNLOAD_ENV] };

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

async function call(
  name: string,
  args: Record<string, unknown>,
): Promise<{ isError: boolean; text: string; body: Body }> {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { isError: result.isError === true, text, body };
}

/**
 * 1 ページの文書。4 番のオブジェクトは、どこからも参照されない `padding` バイトの
 * ストリームで、ファイルを大きくするためだけにある（相互参照表は手で組む）。
 */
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
  push('%PDF-1.7\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>');
  object(
    4,
    Buffer.concat([
      Buffer.from(`<< /Length ${padding} >>\nstream\n`, 'latin1'),
      Buffer.alloc(padding, 0x20),
      Buffer.from('\nendstream', 'latin1'),
    ]),
  );
  const xref = length;
  push('xref\n0 5\n0000000000 65535 f \n');
  for (let n = 1; n <= 4; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}

/** ちょうど `target` バイトの PDF（`/Length` の桁数で前後するので、合うまで詰め物を直す）。 */
function pdfOfSize(target: number): Buffer {
  let padding = target - paddedPdf(0).length;
  for (let i = 0; i < 5; i++) {
    const bytes = paddedPdf(padding);
    if (bytes.length === target) return bytes;
    padding -= bytes.length - target;
  }
  throw new Error(`could not build a PDF of exactly ${target} bytes`);
}

function setEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'file-size-limit-'));
  big = join(dir, 'over-one-mib.pdf');
  const bytes = paddedPdf(Math.floor(1.2 * MIB));
  writeFileSync(big, bytes);
  bigSize = statSync(big).size;

  const server = new McpServer({ name: 'file-size-limit-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'file-size-limit-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  http = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': bytes.length });
    res.end(bytes);
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', () => r()));
  const address = http.address();
  if (typeof address === 'object' && address) url = `http://127.0.0.1:${address.port}/big.pdf`;
});

afterEach(() => {
  setEnv(FILE_ENV, saved.file);
  setEnv(DOWNLOAD_ENV, saved.download);
});

afterAll(async () => {
  await client?.close();
  await new Promise<void>((r) => http.close(() => r()));
});

describe('26 - 大きさの上限', () => {
  it('対照: 設定が無いとき、1.2 MiB の文書は読める', async () => {
    setEnv(FILE_ENV, undefined);
    expect(bigSize).toBeGreaterThan(MIB);
    const res = await call('get_page_count', { filePath: big });
    expect(res.isError, res.text).toBe(false);
    expect(res.text.trim()).toBe('1');
  });

  it('SPEC-READER-COMMON-ERRORS-009 上限を超えるファイルは実際の上限と大きさを書く', async () => {
    setEnv(FILE_ENV, '1');
    // 0.28.0 までは get_page_count で確かめていた。案 C で範囲読みのツールには上限を当てない
    const res = await call('read_text', { filePath: big });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    // 0.37.0 で旧名（snake_case）を外した。camelCase の名前だけを返す（COMMON-ERRORS-013）
    // 0.43.0 から天井（allowLargeFile で読める大きさ）も書く（COMMON-ERRORS-016）
    expect(res.body.detail).toEqual({
      sizeBytes: bigSize,
      limitBytes: MIB,
      envVar: FILE_ENV,
      ceilingBytes: 1024 * MIB,
    });
    // #86: 大きさと上限はバイト数で書き、MiB の概数は括弧の中
    expect(res.body.error).toContain('1,048,576 bytes (1 MiB)');
    expect(res.body.error).toContain(`${bigSize.toLocaleString('en-US')} bytes (1.2 MiB)`);
    expect(res.body.error).not.toContain('50 MiB');
    expect(res.body.hint).toContain(FILE_ENV);
    expect(res.body.next_actions).toContainEqual({
      action: 'raise_size_limit',
      reason: expect.stringContaining(FILE_ENV),
      example: { env: { [FILE_ENV]: '2' } },
    });
  });

  it('SPEC-READER-COMMON-ERRORS-009 上限を 1 バイトだけ超えるファイルでも、文の中の大きさと上限は別の数になる', async () => {
    // 0.36.0 までは MiB の概数だけを書いていて、どちらも `1 MiB` になった（#86）
    const oneOver = join(mkdtempSync(join(tmpdir(), 'file-size-limit-one-over-')), 'one-over.pdf');
    writeFileSync(oneOver, pdfOfSize(MIB + 1));
    expect(statSync(oneOver).size).toBe(1_048_577);
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', { filePath: oneOver });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.error).toContain('1,048,577 bytes');
    expect(res.body.error).toContain('1,048,576 bytes');
    const raise = (res.body.next_actions as Body[]).find((a) => a.action === 'raise_size_limit');
    expect(raise.example.env[FILE_ENV]).toBe('2');

    // 対照: ちょうど上限の大きさのファイルは断らない
    const exact = join(mkdtempSync(join(tmpdir(), 'file-size-limit-exact-')), 'exact.pdf');
    writeFileSync(exact, pdfOfSize(MIB));
    const ok = await call('read_text', { filePath: exact });
    expect(ok.isError, ok.text).toBe(false);
  });

  it('SPEC-READER-COMMON-ERRORS-013 FILE_TOO_LARGE は新しい名前だけを返す', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', { filePath: big });
    const d = res.body.detail;
    expect(d.sizeBytes).toBe(bigSize);
    expect(d.limitBytes).toBe(1048576);
    expect(d.envVar).toBe(FILE_ENV);
    expect(d).not.toHaveProperty('size_bytes');
    expect(d).not.toHaveProperty('limit_bytes');
    expect(d).not.toHaveProperty('env_var');
  });

  it('SPEC-READER-COMMON-ERRORS-013 example のキーは引数の名前のまま', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', { filePath: big });
    const first = (res.body.next_actions as Body[])[0];
    expect(Object.keys(first.example).sort()).toEqual(['filePath', 'pages']);
    expect(first.example.file_path).toBeUndefined();
    // 最上位の項目の名前も変えない
    expect(Object.keys(res.body)).toContain('next_actions');
  });

  it('SPEC-READER-COMMON-ERRORS-009 案内された値にすると同じファイルを読める', async () => {
    setEnv(FILE_ENV, '1');
    const refused = await call('read_text', { filePath: big });
    const raise = (refused.body.next_actions as Body[]).find(
      (a) => a.action === 'raise_size_limit',
    );
    setEnv(FILE_ENV, raise.example.env[FILE_ENV]);
    const res = await call('read_text', { filePath: big });
    expect(res.isError, res.text).toBe(false);
  });

  it('SPEC-READER-COMMON-ERRORS-009 read_url の上限は別の環境変数で決まる', async () => {
    setEnv(DOWNLOAD_ENV, '1');
    setEnv(FILE_ENV, '100');
    const res = await call('read_url', { url });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    expect(res.body.detail).toEqual({
      sizeBytes: bigSize,
      limitBytes: MIB,
      envVar: DOWNLOAD_ENV,
    });
    expect(res.body.error).toContain('The remote PDF is ');
    expect(res.body.error).toContain('1,048,576 bytes (1 MiB)');
    expect(res.body.hint).toContain(DOWNLOAD_ENV);
    expect(res.body.next_actions[0].example).toEqual({ env: { [DOWNLOAD_ENV]: '2' } });

    // 対照: ダウンロードの上限を下げなければ、同じ URL を読める
    setEnv(DOWNLOAD_ENV, undefined);
    const ok = await call('read_url', { url });
    expect(ok.isError, ok.text).toBe(false);
  });

  it('SPEC-READER-COMMON-ERRORS-005 next_actions はこのサーバーに無いツールを案内しない', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', { filePath: big });
    const tools = (await client.listTools()).tools.map((t) => t.name);
    const actions = (res.body.next_actions as Array<{ action: string }>).map((a) => a.action);
    expect(actions).not.toContain('split_pdf');
    // 受け側が分岐に使う値のうち、ツールの名前でないもの（005 の一覧）
    // allow_large_file は COMMON-ERRORS-016 で足した値（ツールの名前ではない）
    const verbs = [
      'verify_file_path',
      'raise_size_limit',
      'retry_later',
      'verify_url',
      'allow_large_file',
    ];
    for (const action of actions) expect([...tools, ...verbs], action).toContain(action);
    const prose = [res.body.hint, ...res.body.next_actions.map((a: Body) => a.reason)].join(' ');
    expect(prose).not.toMatch(/split it|split the pdf|smaller (parts|files)/i);
    expect(prose).toContain('no tool that splits');
  });
});

/**
 * 案 C（#59 の段階 5・#56）: 上限は、メモリーがファイルの大きさとともに増える読みにだけ
 * 当てる。範囲だけを読むツールのメモリーは、1 GiB でも 2.5 GiB でも約 150 MiB だった
 * （2026-12-05 実測。proposal `size-limit-for-whole-reads`）。
 */
describe('26 - 大きさの上限を当てる読み（案 C）', () => {
  let taggedBig = '';
  beforeAll(() => {
    taggedBig = join(mkdtempSync(join(tmpdir(), 'file-size-limit-tagged-')), 'tagged.pdf');
    writeSparsePdf(taggedBig, Math.floor(1.2 * MIB), { tagged: true });
  });

  it('対照: 上限を下げなければ、タグ付きの 1.2 MiB の文書から構造で読める', async () => {
    setEnv(FILE_ENV, undefined);
    for (const name of ['summarize', 'extract_tables', 'extract_structured_text']) {
      const res = await call(name, { filePath: taggedBig });
      expect(res.isError, `${name}: ${res.text}`).toBe(false);
    }
    const structured = await call('extract_structured_text', { filePath: taggedBig });
    expect(structured.text).toContain(SPARSE_TEXT);
  });

  const PAGE_TOOLS = ['read_text', 'search_text', 'read_images', 'inspect_annotations'] as const;
  const extra = (name: string): Record<string, unknown> =>
    name === 'search_text' ? { query: 'Hello' } : {};

  for (const name of PAGE_TOOLS) {
    it(`SPEC-READER-COMMON-ERRORS-009 pages を渡せば全体を読まずに済むツールは pages を渡す手を先に案内する（${name}）`, async () => {
      setEnv(FILE_ENV, '1');
      const res = await call(name, { filePath: big, ...extra(name) });
      expect(res.isError).toBe(true);
      expect(res.body.code).toBe('FILE_TOO_LARGE');
      const actions = res.body.next_actions as Body[];
      // 0.43.0 から pages の手と raise_size_limit の間に allow_large_file（COMMON-ERRORS-016）
      expect(actions).toHaveLength(3);
      expect(actions[0].action).toBe(name);
      expect(actions[0].example).toEqual({ filePath: big, pages: '1', ...extra(name) });
      expect(actions[1].action).toBe('allow_large_file');
      expect(actions[2].action).toBe('raise_size_limit');
    });

    it(`SPEC-READER-COMMON-ERRORS-009 案内された pages を渡すと同じ上限のまま読める（${name}）`, async () => {
      setEnv(FILE_ENV, '1');
      const refused = await call(name, { filePath: big, ...extra(name) });
      const res = await call(name, refused.body.next_actions[0].example);
      expect(res.isError, res.text).toBe(false);
    });
  }

  // extract_structured_text は pages を渡せば、返す要素の文字が載るページだけを読む（#67）。
  // 構造木が要るので、検体はタグ付きにする
  it('SPEC-READER-COMMON-ERRORS-009 pages を渡せば全体を読まずに済むツールは pages を渡す手を先に案内する（extract_structured_text）', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('extract_structured_text', { filePath: taggedBig });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    const actions = res.body.next_actions as Body[];
    expect(actions.map((a) => a.action)).toEqual([
      'extract_structured_text',
      'allow_large_file',
      'raise_size_limit',
    ]);
    expect(actions[0].example).toEqual({ filePath: taggedBig, pages: '1' });
  });

  it('SPEC-READER-COMMON-ERRORS-009 案内された pages を渡すと同じ上限のまま読める（extract_structured_text）', async () => {
    setEnv(FILE_ENV, '1');
    const refused = await call('extract_structured_text', { filePath: taggedBig });
    const res = await call('extract_structured_text', refused.body.next_actions[0].example);
    expect(res.isError, res.text).toBe(false);
    expect(res.text).toContain(SPARSE_TEXT);
  });

  // summarize・extract_tables は pages の有無にかかわらず全体を読む。検体はタグ付きにする
  for (const name of ['summarize', 'extract_tables']) {
    it(`SPEC-READER-COMMON-ERRORS-009 pages を渡しても全体を読むツールは pages を渡す手を案内しない（${name}）`, async () => {
      setEnv(FILE_ENV, '1');
      const args = name === 'summarize' ? {} : { pages: '1' };
      const res = await call(name, { filePath: taggedBig, ...args });
      expect(res.isError, res.text).toBe(true);
      expect(res.body.code).toBe('FILE_TOO_LARGE');
      expect((res.body.next_actions as Body[]).map((a) => a.action)).toEqual([
        'allow_large_file',
        'raise_size_limit',
      ]);
    });
  }

  it('SPEC-READER-COMMON-ERRORS-009 全オブジェクトを解析するツールには上限を当てる', async () => {
    setEnv(FILE_ENV, '1');
    const small = join(mkdtempSync(join(tmpdir(), 'file-size-limit-small-')), 'small.pdf');
    writeSparsePdf(small, 1024);
    const structure = await call('inspect_structure', { filePath: big });
    expect(structure.body?.code, structure.text).toBe('FILE_TOO_LARGE');
    const compared = await call('compare_structure', { filePath1: small, filePath2: big });
    expect(compared.body?.code, compared.text).toBe('FILE_TOO_LARGE');
  });

  it('SPEC-READER-COMMON-ERRORS-009 範囲だけを読むツールには上限を当てない', async () => {
    setEnv(FILE_ENV, '1');
    const calls: Array<[string, Record<string, unknown>]> = [
      ['get_page_count', {}],
      ['get_metadata', {}],
      ['inspect_catalog', {}],
      ['inspect_fonts', {}],
      ['inspect_signatures', {}],
      ['inspect_tags', {}],
      ['locate_objects', { objectNumbers: [3] }],
      ['render_page', { pages: '1', dpi: 36 }],
      ...PAGE_TOOLS.map((n): [string, Record<string, unknown>] => [n, { pages: '1', ...extra(n) }]),
    ];
    for (const [name, args] of calls) {
      const res = await call(name, { filePath: big, ...args });
      expect(res.isError, `${name}: ${res.text}`).toBe(false);
    }
  });

  it('SPEC-READER-COMMON-ERRORS-009 相互参照表を組み直すために全体を読むときは上限を当てる', async () => {
    const broken = join(mkdtempSync(join(tmpdir(), 'file-size-limit-broken-')), 'broken.pdf');
    writeSparsePdf(broken, Math.floor(1.2 * MIB), { brokenStartxref: true });
    // 対照: 上限を下げなければ、組み直して読める
    setEnv(FILE_ENV, undefined);
    for (const name of ['get_page_count', 'inspect_catalog']) {
      const ok = await call(name, { filePath: broken });
      expect(ok.isError, `${name}: ${ok.text}`).toBe(false);
    }
    setEnv(FILE_ENV, '1');
    for (const name of ['get_page_count', 'inspect_catalog']) {
      const res = await call(name, { filePath: broken });
      expect(res.body?.code, `${name}: ${res.text}`).toBe('FILE_TOO_LARGE');
    }
  });
});

/**
 * 2 GiB を超えるファイル（SPEC-READER-COMMON-ERRORS-011）。Node の `fs.readFile` は
 * 2,147,483,647 バイトを超えるファイルを読めない。0.28.0 は INTERNAL_ERROR を返し、
 * `summarize` は射程に `NOT DONE — INTERNAL_ERROR` と書いて成功の応答にしていた。
 * 穴の空いたファイルで組み立てるので、ディスクはほとんど使わない。
 */
describe('26 - 2 GiB を超えるファイル', () => {
  const NODE_MAX = 2_147_483_647;
  let huge = '';
  let hugeSize = 0;

  beforeAll(() => {
    huge = join(mkdtempSync(join(tmpdir(), 'file-size-limit-huge-')), 'huge.pdf');
    hugeSize = writeSparsePdf(huge, NODE_MAX + 1024 * 1024);
  });

  it('SPEC-READER-COMMON-ERRORS-011 上限を上げていても 2 GiB を超えるファイルは全体を読まずに断る', async () => {
    setEnv(FILE_ENV, '4096');
    const res = await call('read_text', { filePath: huge });
    expect(res.isError, res.text).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    expect(res.body.detail).toEqual({
      sizeBytes: hugeSize,
      limitBytes: NODE_MAX,
    });
    expect(res.body.error).toContain(`${hugeSize.toLocaleString('en-US')} bytes`);
    expect(res.body.error).toContain('2,147,483,647 bytes');
    const actions = res.body.next_actions as Body[];
    expect(actions.map((a) => a.action)).not.toContain('raise_size_limit');
    expect(actions[0].action).toBe('read_text');
    expect(actions[0].example.pages).toBe('1');
  });

  it('SPEC-READER-COMMON-ERRORS-011 2 GiB を超えるファイルでも pages を渡せば読める', async () => {
    setEnv(FILE_ENV, '4096');
    const refused = await call('read_text', { filePath: huge });
    const res = await call('read_text', refused.body.next_actions[0].example);
    expect(res.isError, res.text).toBe(false);
    expect(res.text).toContain(SPARSE_TEXT);
  });

  it('SPEC-READER-COMMON-ERRORS-011 summarize は 2 GiB を超えるファイルを射程の INTERNAL_ERROR にしない', async () => {
    setEnv(FILE_ENV, '4096');
    const res = await call('summarize', { filePath: huge });
    expect(res.isError, res.text).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.text).not.toContain('INTERNAL_ERROR');
    expect((res.body.next_actions as Body[]).map((a) => a.action)).toEqual(['read_text']);
  });
});
