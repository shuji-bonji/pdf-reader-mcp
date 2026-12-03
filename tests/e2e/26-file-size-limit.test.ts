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
    const res = await call('get_page_count', { file_path: big });
    expect(res.isError, res.text).toBe(false);
    expect(res.text.trim()).toBe('1');
  });

  it('SPEC-READER-COMMON-ERRORS-009 上限を超えるファイルは実際の上限と大きさを書く', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('get_page_count', { file_path: big });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    expect(res.body.detail).toEqual({
      size_bytes: bigSize,
      limit_bytes: MIB,
      env_var: FILE_ENV,
    });
    expect(res.body.error).toContain('1 MiB');
    expect(res.body.error).toContain('1.2 MiB');
    expect(res.body.error).not.toContain('50');
    expect(res.body.hint).toContain(FILE_ENV);
    expect(res.body.next_actions).toEqual([
      {
        action: 'raise_size_limit',
        reason: expect.stringContaining(FILE_ENV),
        example: { env: { [FILE_ENV]: '2' } },
      },
    ]);
  });

  it('SPEC-READER-COMMON-ERRORS-009 案内された値にすると同じファイルを読める', async () => {
    setEnv(FILE_ENV, '1');
    const refused = await call('get_page_count', { file_path: big });
    const value = refused.body.next_actions[0].example.env[FILE_ENV];
    setEnv(FILE_ENV, value);
    const res = await call('get_page_count', { file_path: big });
    expect(res.isError, res.text).toBe(false);
    expect(res.text.trim()).toBe('1');
  });

  it('SPEC-READER-COMMON-ERRORS-009 read_url の上限は別の環境変数で決まる', async () => {
    setEnv(DOWNLOAD_ENV, '1');
    setEnv(FILE_ENV, '100');
    const res = await call('read_url', { url });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    expect(res.body.detail).toEqual({
      size_bytes: bigSize,
      limit_bytes: MIB,
      env_var: DOWNLOAD_ENV,
    });
    expect(res.body.hint).toContain(DOWNLOAD_ENV);
    expect(res.body.next_actions[0].example).toEqual({ env: { [DOWNLOAD_ENV]: '2' } });

    // 対照: ダウンロードの上限を下げなければ、同じ URL を読める
    setEnv(DOWNLOAD_ENV, undefined);
    const ok = await call('read_url', { url });
    expect(ok.isError, ok.text).toBe(false);
  });

  it('SPEC-READER-COMMON-ERRORS-005 next_actions はこのサーバーに無いツールを案内しない', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('get_page_count', { file_path: big });
    const tools = (await client.listTools()).tools.map((t) => t.name);
    const actions = (res.body.next_actions as Array<{ action: string }>).map((a) => a.action);
    expect(actions).not.toContain('split_pdf');
    // 受け側が分岐に使う値のうち、ツールの名前でないもの（005 の一覧）
    const verbs = ['verify_file_path', 'raise_size_limit', 'retry_later', 'verify_url'];
    for (const action of actions) expect([...tools, ...verbs], action).toContain(action);
    const prose = [res.body.hint, ...res.body.next_actions.map((a: Body) => a.reason)].join(' ');
    expect(prose).not.toMatch(/split it|split the pdf|smaller (parts|files)/i);
    expect(prose).toContain('no tool that splits');
  });
});
