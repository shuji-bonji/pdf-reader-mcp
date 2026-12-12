/**
 * SPEC-READER-ALLOWED-DIRS-001〜004: ファイルのパスは許可フォルダーの中だけ読む（0.35.0）。
 *
 * 環境変数 PDF_READER_ALLOWED_DIRS か、設定ファイル（pdf-verify-mcp・pdf-writer-mcp と共有）の
 * allowedDirs に書いたフォルダーの中だけを読む。設定は必須。
 */

import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { allowedDirsNotice } from '../../src/services/allowed-dirs.js';
import { registerAllTools } from '../../src/tools/index.js';
import { FIXTURES } from './setup.js';

let client: Client;
const ENV_KEYS = ['PDF_READER_ALLOWED_DIRS', 'PDF_AGENT_STACK_CONFIG'] as const;
const envBefore: Record<string, string | undefined> = {};
let root: string;
let inside: string;
let outside: string;
let pdfInside: string;
let pdfOutside: string;

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({
    name,
    arguments: { response_format: 'json', ...args },
  })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: Record<string, unknown> & { detail?: Record<string, unknown> } = {};
  try {
    body = JSON.parse(text);
  } catch {
    // 成功の本文が JSON でないツールもある
  }
  return { isError: result.isError === true, text, body };
}

beforeAll(async () => {
  for (const k of ENV_KEYS) envBefore[k] = process.env[k];
  root = mkdtempSync(join(tmpdir(), 'pdf-reader-allowed-'));
  inside = join(root, 'work');
  outside = join(root, 'work-other');
  mkdirSync(inside);
  mkdirSync(outside);
  pdfInside = join(inside, 'simple.pdf');
  pdfOutside = join(outside, 'simple.pdf');
  copyFileSync(FIXTURES.simple, pdfInside);
  copyFileSync(FIXTURES.simple, pdfOutside);
  const server = new McpServer({ name: 'allowed-dirs-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'allowed-dirs-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

beforeEach(() => {
  process.env.PDF_READER_ALLOWED_DIRS = inside;
  process.env.PDF_AGENT_STACK_CONFIG = join(root, 'no-such-config.json');
});

afterAll(async () => {
  await client?.close();
  for (const k of ENV_KEYS) {
    if (envBefore[k] === undefined) delete process.env[k];
    else process.env[k] = envBefore[k];
  }
});

describe('SPEC-READER-ALLOWED-DIRS-001 許可したフォルダーの外のファイルを読まない', () => {
  it('SPEC-READER-ALLOWED-DIRS-001 外のファイルを読まずに断る', async () => {
    const res = await call('get_page_count', { file_path: pdfOutside });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail).toMatchObject({
      reason: 'OUTSIDE_ALLOWED_DIRS',
      argument: 'file_path',
    });
  });

  it('SPEC-READER-ALLOWED-DIRS-001 外の存在しないパスも有無を明かさない', async () => {
    const res = await call('read_text', { file_path: join(outside, 'no-such.pdf') });
    expect(res.body.detail?.reason).toBe('OUTSIDE_ALLOWED_DIRS');
    expect(res.body.code).not.toBe('DOC_NOT_FOUND');
  });

  it('SPEC-READER-ALLOWED-DIRS-001 中のシンボリックリンクが外を指していれば断る', async () => {
    const link = join(inside, 'link.pdf');
    try {
      symlinkSync(pdfOutside, link);
    } catch {
      // 2 回目以降はある
    }
    const res = await call('get_metadata', { file_path: link });
    expect(res.body.detail?.reason).toBe('OUTSIDE_ALLOWED_DIRS');
    expect(res.text).not.toContain('work-other');
  });

  it('SPEC-READER-ALLOWED-DIRS-001 compare_structure は断った引数の名前を返す', async () => {
    const res = await call('compare_structure', {
      file_path_1: pdfInside,
      file_path_2: pdfOutside,
    });
    expect(res.body.detail).toMatchObject({
      reason: 'OUTSIDE_ALLOWED_DIRS',
      argument: 'file_path_2',
    });
  });

  it('SPEC-READER-ALLOWED-DIRS-001 中のファイルは今までどおり読む', async () => {
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.isError).toBe(false);
  });
});

describe('SPEC-READER-ALLOWED-DIRS-002 断るときは、引数とパスと許可したフォルダーを返す', () => {
  it('SPEC-READER-ALLOWED-DIRS-002 本文に引数・パス・許可したフォルダー・環境変数の名前がある', async () => {
    const res = await call('get_page_count', { file_path: pdfOutside });
    expect(res.body.detail).toMatchObject({
      path: pdfOutside,
      allowed_dirs: [expect.any(String)],
      env_var: 'PDF_READER_ALLOWED_DIRS',
    });
    expect(res.body.hint).toContain('PDF_READER_ALLOWED_DIRS');
    expect(res.body.retryable).toBe(true);
  });
});

describe('SPEC-READER-ALLOWED-DIRS-003 設定は必須とし、設定ファイルからも読む', () => {
  it('SPEC-READER-ALLOWED-DIRS-003 設定が無ければ断る', async () => {
    delete process.env.PDF_READER_ALLOWED_DIRS;
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail).toMatchObject({ reason: 'ALLOWED_DIRS_NOT_SET', allowed_dirs: [] });
  });

  it('SPEC-READER-ALLOWED-DIRS-003 設定ファイルの allowedDirs を読む', async () => {
    delete process.env.PDF_READER_ALLOWED_DIRS;
    const config = join(root, 'config.json');
    writeFileSync(config, JSON.stringify({ allowedDirs: [inside] }));
    process.env.PDF_AGENT_STACK_CONFIG = config;
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-ALLOWED-DIRS-003 設定が無くても read_url は断らない', async () => {
    delete process.env.PDF_READER_ALLOWED_DIRS;
    const res = await call('read_url', { url: 'http://127.0.0.1:9/a.pdf' });
    expect(res.body.detail?.reason).toBe('DESTINATION_NOT_PUBLIC');
  });
});

describe('SPEC-READER-ALLOWED-DIRS-004 設定が無いことを、起動時とクライアントへの説明で知らせる', () => {
  it('SPEC-READER-ALLOWED-DIRS-004 設定が無いとき instructions の先頭で知らせる', () => {
    delete process.env.PDF_READER_ALLOWED_DIRS;
    expect(allowedDirsNotice()).toMatch(/^IMPORTANT — NOT CONFIGURED/);
  });

  it('SPEC-READER-ALLOWED-DIRS-004 設定があれば知らせる文は無い', () => {
    expect(allowedDirsNotice()).toBe('');
  });
});
