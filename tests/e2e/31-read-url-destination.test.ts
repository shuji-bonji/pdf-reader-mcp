/**
 * SPEC-READER-READ-URL-001〜004: read_url の接続先の検査。
 *
 * 外の網には触れない。127.0.0.1 で待つサーバーが受けたリクエストの数で、
 * 「接続しなかった」ことを確かめる。名前解決は差し替える。
 */

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isPublicAddress } from '../../src/services/destination-check.js';
import { setResolverForTesting } from '../../src/services/url-fetcher.js';
import { registerAllTools } from '../../src/tools/index.js';
import { FIXTURES } from './setup.js';

let client: Client;
const servers: Server[] = [];
const ENV_KEYS = ['PDF_READER_PRIVATE_HOSTS', 'PDF_AGENT_STACK_CONFIG'] as const;
const envBefore: Record<string, string | undefined> = {};

/** 受けたリクエストを数えるサーバー。handler を省くと PDF を返す */
async function countingServer(
  handler?: (url: string) => { status: number; headers?: Record<string, string> } | undefined,
): Promise<{ port: number; hits: () => number }> {
  let hits = 0;
  const pdf = readFileSync(FIXTURES.simple);
  const server = createServer((req, res) => {
    hits++;
    const r = handler?.(req.url ?? '/');
    if (r) {
      res.writeHead(r.status, r.headers).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': pdf.length });
    res.end(pdf);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const address = server.address();
  if (typeof address !== 'object' || !address) throw new Error('no address');
  return { port: address.port, hits: () => hits };
}

async function readUrl(url: string) {
  const result = (await client.callTool({ name: 'read_url', arguments: { url } })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: Record<string, unknown> & { detail?: Record<string, unknown> } = {};
  try {
    body = JSON.parse(text);
  } catch {
    // 成功のときは本文（Markdown）
  }
  return { isError: result.isError === true, text, body };
}

beforeAll(async () => {
  for (const k of ENV_KEYS) envBefore[k] = process.env[k];
  const server = new McpServer({ name: 'read-url-destination-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'read-url-destination-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

beforeEach(() => {
  delete process.env.PDF_READER_PRIVATE_HOSTS;
  // 手元の設定ファイルを読まないように、無い場所を指す
  process.env.PDF_AGENT_STACK_CONFIG = join(tmpdir(), 'pdf-reader-no-such-config.json');
});

afterEach(() => {
  setResolverForTesting();
});

afterAll(async () => {
  await client?.close();
  for (const s of servers) {
    s.closeAllConnections?.();
    await new Promise<void>((r) => s.close(() => r()));
  }
  for (const k of ENV_KEYS) {
    if (envBefore[k] === undefined) delete process.env[k];
    else process.env[k] = envBefore[k];
  }
});

describe('SPEC-READER-READ-URL-001 公開でないアドレスには接続しない', () => {
  it('SPEC-READER-READ-URL-001 ループバックのアドレスの URL を、接続せずに断る', async () => {
    const s = await countingServer();
    const res = await readUrl(`http://127.0.0.1:${s.port}/a.pdf`);
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.reason).toBe('DESTINATION_NOT_PUBLIC');
    expect(res.body.detail?.host).toBe('127.0.0.1');
    expect(s.hits()).toBe(0);
  });

  it('SPEC-READER-READ-URL-001 公開でないブロックのアドレスを、どの書き方でも公開でないと判定する', () => {
    for (const a of [
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::a00:1',
      '2002:7f00:1::',
      '2001:db8::1',
      '3fff::1',
      '224.0.0.1',
      '255.255.255.255',
    ]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
  });

  it('SPEC-READER-READ-URL-001 10 進で書いた IPv4 のホストも断る', async () => {
    const res = await readUrl('http://2130706433/a.pdf');
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.host).toBe('127.0.0.1');
  });

  it('SPEC-READER-READ-URL-001 公開のアドレスは公開と判定する', () => {
    for (const a of ['8.8.8.8', '2001:4860:4860::8888', '64:ff9b::808:808', '2001:3::1']) {
      expect(isPublicAddress(a), a).toBe(true);
    }
  });
});

describe('SPEC-READER-READ-URL-002 ホスト名は解決したアドレスで判定し、確かめたアドレスにだけ接続する', () => {
  it('SPEC-READER-READ-URL-002 ループバックに解決されるホスト名を、接続せずに断る', async () => {
    const s = await countingServer();
    const res = await readUrl(`http://localhost:${s.port}/a.pdf`);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.host).toBe('localhost');
    expect(s.hits()).toBe(0);
  });

  it('SPEC-READER-READ-URL-002 判定の後に答えが変わる名前解決でも、公開でないアドレスに接続しない', async () => {
    const s = await countingServer();
    // 公開のアドレスと 127.0.0.1 の両方を返す名前解決。1 つでも公開でなければ断る
    let calls = 0;
    setResolverForTesting((_host, cb) => {
      calls++;
      cb(null, [
        { address: calls === 1 ? '8.8.8.8' : '127.0.0.1', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]);
    });
    const res = await readUrl(`http://rebind.example:${s.port}/a.pdf`);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.host).toBe('rebind.example');
    expect(s.hits()).toBe(0);
    // 解決したアドレスは本文に書かない（「人が判断すること」の 3）
    expect(res.text).not.toContain('8.8.8.8');
  });

  it('SPEC-READER-READ-URL-002 解決できないホスト名は、今までどおり取得の失敗として返す', async () => {
    const res = await readUrl('http://no-such-host.invalid/a.pdf');
    expect(res.body.code).toBe('SOURCE_UNAVAILABLE');
  });
});

describe('SPEC-READER-READ-URL-003 転送先にも同じ検査をかける', () => {
  it('SPEC-READER-READ-URL-003 許可したホストから、公開でないアドレスへの転送を断る', async () => {
    const target = await countingServer();
    const origin = await countingServer(() => ({
      status: 302,
      headers: { location: `http://127.0.0.1:${target.port}/a.pdf` },
    }));
    process.env.PDF_READER_PRIVATE_HOSTS = 'localhost';
    const res = await readUrl(`http://localhost:${origin.port}/`);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.host).toBe('127.0.0.1');
    expect(res.body.detail?.redirected_from).toBe('localhost');
    expect(origin.hits()).toBe(1);
    expect(target.hits()).toBe(0);
  });

  it('SPEC-READER-READ-URL-003 許可したホストの中での転送は追う', async () => {
    const s = await countingServer((url) =>
      url === '/start' ? { status: 302, headers: { location: '/a.pdf' } } : undefined,
    );
    process.env.PDF_READER_PRIVATE_HOSTS = '127.0.0.1';
    const res = await readUrl(`http://127.0.0.1:${s.port}/start`);
    expect(res.isError).toBe(false);
    expect(s.hits()).toBe(2);
  });

  it('SPEC-READER-READ-URL-003 転送が 20 回を超えると、0.32.0 と同じ code で断る', async () => {
    const s = await countingServer(() => ({ status: 302, headers: { location: '/loop' } }));
    process.env.PDF_READER_PRIVATE_HOSTS = '127.0.0.1';
    const res = await readUrl(`http://127.0.0.1:${s.port}/loop`);
    expect(res.body.code).toBe('SOURCE_UNAVAILABLE');
    expect(s.hits()).toBe(21);
  });
});

describe('SPEC-READER-READ-URL-004 PDF_READER_PRIVATE_HOSTS に書いたホストには接続する', () => {
  it('SPEC-READER-READ-URL-004 書いたホストの PDF は読める', async () => {
    const s = await countingServer();
    process.env.PDF_READER_PRIVATE_HOSTS = '127.0.0.1';
    const res = await readUrl(`http://127.0.0.1:${s.port}/a.pdf`);
    expect(res.isError).toBe(false);
    expect(s.hits()).toBe(1);
  });

  it('SPEC-READER-READ-URL-004 書いていないホストは断る', async () => {
    const s = await countingServer();
    process.env.PDF_READER_PRIVATE_HOSTS = 'intranet.example';
    const res = await readUrl(`http://127.0.0.1:${s.port}/a.pdf`);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.env_var).toBe('PDF_READER_PRIVATE_HOSTS');
    expect(String(res.body.hint)).toContain('PDF_READER_PRIVATE_HOSTS');
    expect(s.hits()).toBe(0);
  });

  it('SPEC-READER-READ-URL-004 大文字と末尾の点の違いは同じホストとする', async () => {
    const s = await countingServer();
    process.env.PDF_READER_PRIVATE_HOSTS = 'LocalHost';
    const res = await readUrl(`http://localhost.:${s.port}/a.pdf`);
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-READ-URL-004 環境変数が無いとき、設定ファイルの privateHosts を読む', async () => {
    const s = await countingServer();
    const dir = mkdtempSync(join(tmpdir(), 'pdf-reader-config-'));
    const config = join(dir, 'config.json');
    writeFileSync(config, JSON.stringify({ privateHosts: ['127.0.0.1'] }));
    process.env.PDF_AGENT_STACK_CONFIG = config;
    const res = await readUrl(`http://127.0.0.1:${s.port}/a.pdf`);
    expect(res.isError).toBe(false);
  });
});
