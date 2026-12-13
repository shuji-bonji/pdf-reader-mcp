/**
 * SPEC-READER-LOCATIONS-001〜005: ファイルのパスは読んでよい場所の中だけ読む（0.35.0）。
 *
 * 入力の置き場所（PDF_INPUT_DIRS・inputDirs）と出力先（PDF_OUTPUT_DIR・outputDir）の中だけを読む。
 * 相対パスはこの 2 つを基準に解決する。設定ファイルは pdf-verify-mcp・pdf-writer-mcp と共有する。
 */

import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { locationsNotice, locationsStartupNote } from '../../src/services/locations.js';
import { registerAllTools } from '../../src/tools/index.js';
import { FIXTURES } from './setup.js';

let client: Client;
const ENV_KEYS = [
  'PDF_INPUT_DIRS',
  'PDF_OUTPUT_DIR',
  'PDF_WRITER_ALLOWED_DIRS',
  'PDF_AGENT_STACK_CONFIG',
] as const;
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
  root = mkdtempSync(join(tmpdir(), 'pdf-reader-locations-'));
  inside = join(root, 'work');
  outside = join(root, 'work-other');
  mkdirSync(inside);
  mkdirSync(outside);
  pdfInside = join(inside, 'simple.pdf');
  pdfOutside = join(outside, 'simple.pdf');
  copyFileSync(FIXTURES.simple, pdfInside);
  copyFileSync(FIXTURES.simple, pdfOutside);
  copyFileSync(FIXTURES.simple, join(inside, 'second.pdf'));
  const server = new McpServer({ name: 'locations-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'locations-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

beforeEach(() => {
  process.env.PDF_INPUT_DIRS = inside;
  delete process.env.PDF_OUTPUT_DIR;
  delete process.env.PDF_WRITER_ALLOWED_DIRS;
  process.env.PDF_AGENT_STACK_CONFIG = join(root, 'no-such-config.json');
});

afterAll(async () => {
  await client?.close();
  for (const k of ENV_KEYS) {
    if (envBefore[k] === undefined) delete process.env[k];
    else process.env[k] = envBefore[k];
  }
});

describe('SPEC-READER-LOCATIONS-001 読んでよい場所の外のファイルを読まない', () => {
  it('SPEC-READER-LOCATIONS-001 外のファイルを読まずに断る', async () => {
    const res = await call('get_page_count', { file_path: pdfOutside });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail).toMatchObject({ reason: 'OUTSIDE_LOCATIONS', argument: 'file_path' });
  });

  it('SPEC-READER-LOCATIONS-001 外の存在しないパスも有無を明かさない', async () => {
    const res = await call('read_text', { file_path: join(outside, 'no-such.pdf') });
    expect(res.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
    expect(res.body.code).not.toBe('DOC_NOT_FOUND');
  });

  it('SPEC-READER-LOCATIONS-001 中のシンボリックリンクが外を指していれば断る', async () => {
    const link = join(inside, 'link.pdf');
    try {
      symlinkSync(pdfOutside, link);
    } catch {
      // 2 回目以降はある
    }
    const res = await call('get_metadata', { file_path: link });
    expect(res.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
    expect(res.text).not.toContain('work-other');
  });

  it('SPEC-READER-LOCATIONS-001 compare_structure は断った引数の名前を返す', async () => {
    const res = await call('compare_structure', {
      file_path_1: pdfInside,
      file_path_2: pdfOutside,
    });
    expect(res.body.detail).toMatchObject({ reason: 'OUTSIDE_LOCATIONS', argument: 'file_path_2' });
  });

  it('SPEC-READER-LOCATIONS-001 中のファイルは今までどおり読む', async () => {
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-LOCATIONS-001 出力先の中のファイルも読む', async () => {
    delete process.env.PDF_INPUT_DIRS;
    process.env.PDF_OUTPUT_DIR = outside;
    const res = await call('get_page_count', { file_path: pdfOutside });
    expect(res.isError).toBe(false);
  });
});

describe('SPEC-READER-LOCATIONS-002 相対パスは入力の置き場所と出力先を基準に解決する', () => {
  it('SPEC-READER-LOCATIONS-002 相対パスは入力の置き場所と出力先を基準に解決する', async () => {
    const res = await call('get_page_count', { file_path: 'simple.pdf' });
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-LOCATIONS-002 compare_structure の 2 つの引数も相対パスで渡せる', async () => {
    const res = await call('compare_structure', {
      file_path_1: 'simple.pdf',
      file_path_2: 'second.pdf',
    });
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-LOCATIONS-002 2 か所で見つかる相対パスは候補を示して断る', async () => {
    process.env.PDF_INPUT_DIRS = [inside, outside].join(delimiter);
    const res = await call('get_page_count', { file_path: 'simple.pdf' });
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.reason).toBe('AMBIGUOUS_PATH');
    expect(res.body.detail?.candidates).toHaveLength(2);
  });

  it('SPEC-READER-LOCATIONS-002 見つからない相対パスは DOC_NOT_FOUND', async () => {
    const res = await call('read_text', { file_path: 'no-such.pdf' });
    expect(res.body.code).toBe('DOC_NOT_FOUND');
    expect(res.body.detail?.reason).toBe('NOT_FOUND_IN_LOCATIONS');
  });

  it('SPEC-READER-LOCATIONS-002 .. を含む相対パスは断る', async () => {
    const res = await call('get_page_count', { file_path: '../work-other/simple.pdf' });
    expect(res.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
  });

  it('SPEC-READER-LOCATIONS-002 外を指すシンボリックリンクの相対パスは OUTSIDE_LOCATIONS で断る', async () => {
    try {
      symlinkSync(pdfOutside, join(inside, 'innocent-link.pdf'));
    } catch {
      return; // シンボリックリンクを作れない環境では飛ばす
    }
    const res = await call('get_page_count', { file_path: 'innocent-link.pdf' });
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
    expect(res.body.detail?.argument).toBe('file_path');
    expect(res.text).not.toContain('work-other');
  });

  it('SPEC-READER-LOCATIONS-002 外を指すフォルダーのリンクの下は、ファイルが無くても OUTSIDE_LOCATIONS で断る', async () => {
    try {
      symlinkSync(outside, join(inside, 'linked-folder'));
    } catch {
      return;
    }
    const res = await call('get_page_count', { file_path: 'linked-folder/no-such.pdf' });
    expect(res.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
    expect(res.text).not.toContain('work-other');
  });
});

describe('SPEC-READER-LOCATIONS-003 断るときは、引数とパスと場所を返す', () => {
  it('SPEC-READER-LOCATIONS-003 断った本文に引数・パス・場所と環境変数の名前がある', async () => {
    const res = await call('get_page_count', { file_path: pdfOutside });
    expect(res.body.detail).toMatchObject({
      path: pdfOutside,
      input_dirs: [expect.any(String)],
    });
    expect(res.body.hint).toContain('PDF_INPUT_DIRS');
    expect(res.body.retryable).toBe(true);
  });
});

describe('SPEC-READER-COMMON-ERRORS-012 detail の項目名は camelCase で書き、移行の版では旧名でも返す', () => {
  it('SPEC-READER-COMMON-ERRORS-012 読んでよい場所の外のパスは、場所を新しい名前と旧名の両方で返す', async () => {
    const res = await call('get_page_count', { file_path: pdfOutside });
    const d = res.body.detail;
    expect(d.reason).toBe('OUTSIDE_LOCATIONS');
    expect(Array.isArray(d.inputDirs)).toBe(true);
    expect(d.inputDirs.length).toBeGreaterThan(0);
    expect(d.input_dirs).toEqual(d.inputDirs);
    expect(d.output_dir).toEqual(d.outputDir);
  });

  it('SPEC-READER-COMMON-ERRORS-012 設定が無いときは、設定ファイルの場所を新しい名前と旧名の両方で返す', async () => {
    delete process.env.PDF_INPUT_DIRS;
    const res = await call('get_page_count', { file_path: pdfInside });
    const d = res.body.detail;
    expect(d.reason).toBe('LOCATIONS_NOT_SET');
    expect(typeof d.configPath).toBe('string');
    expect(d.config_path).toBe(d.configPath);
  });
});

describe('SPEC-READER-LOCATIONS-004 設定は必須とし、無いことを知らせる', () => {
  it('SPEC-READER-LOCATIONS-004 設定が無ければ断る', async () => {
    delete process.env.PDF_INPUT_DIRS;
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.body.code).toBe('INVALID_ARGUMENT');
    expect(res.body.detail).toMatchObject({ reason: 'LOCATIONS_NOT_SET', input_dirs: [] });
  });

  it('SPEC-READER-LOCATIONS-004 設定ファイルの inputDirs を読む', async () => {
    delete process.env.PDF_INPUT_DIRS;
    const config = join(root, 'config.json');
    writeFileSync(config, JSON.stringify({ inputDirs: [inside] }));
    process.env.PDF_AGENT_STACK_CONFIG = config;
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.isError).toBe(false);
  });

  it('SPEC-READER-LOCATIONS-004 設定が無くても read_url は断らない', async () => {
    delete process.env.PDF_INPUT_DIRS;
    const res = await call('read_url', { url: 'http://127.0.0.1:9/a.pdf' });
    expect(res.body.detail?.reason).toBe('DESTINATION_NOT_PUBLIC');
  });

  it('SPEC-READER-LOCATIONS-004 設定が無いとき instructions の先頭で知らせる', () => {
    delete process.env.PDF_INPUT_DIRS;
    expect(locationsNotice()).toMatch(/^IMPORTANT — NOT CONFIGURED/);
  });

  it('SPEC-READER-LOCATIONS-004 設定があれば知らせる文は無い', () => {
    expect(locationsNotice()).toBe('');
  });
});

describe('SPEC-READER-LOCATIONS-005 pdf-writer-mcp 0.34.0 の allowedDirs は読み替えない', () => {
  it('SPEC-READER-LOCATIONS-005 0.34.0 の allowedDirs は読み替えない', async () => {
    delete process.env.PDF_INPUT_DIRS;
    const config = join(root, 'legacy-config.json');
    writeFileSync(config, JSON.stringify({ allowedDirs: [inside] }));
    process.env.PDF_AGENT_STACK_CONFIG = config;
    const res = await call('get_page_count', { file_path: pdfInside });
    expect(res.body.detail?.reason).toBe('LOCATIONS_NOT_SET');
    expect(locationsStartupNote()).toContain('no longer read');
  });
});
