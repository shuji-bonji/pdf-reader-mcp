/**
 * 35 - 引数の名前を camelCase にする（pdf-agent-stack#75）
 *
 * 0.39.0 は新しい名前を公開し、0.38.0 までの名前も受け付けて、受け付けたことを応答の
 * `content` の最後の項目と stderr に出す。0.40.0 で旧名を断る。
 */
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { FIXTURES } from './setup.js';

let client: Client;
let root: string;
let inside: string;
let pdf: string;
let other: string;
const envBefore = {
  inputs: process.env.PDF_INPUT_DIRS,
  config: process.env.PDF_AGENT_STACK_CONFIG,
};

type Content = Array<{ type: string; text?: string }>;

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Content;
  };
  const first = result.content[0]?.text ?? '';
  let body: Record<string, unknown> & { detail?: Record<string, unknown> } = {};
  try {
    body = JSON.parse(first);
  } catch {
    // 本文が JSON でないこともある
  }
  return { isError: result.isError === true, content: result.content, first, body };
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'pdf-reader-argument-names-'));
  inside = join(root, 'work');
  mkdirSync(inside);
  pdf = join(inside, 'simple.pdf');
  other = join(inside, 'other.pdf');
  copyFileSync(FIXTURES.simple, pdf);
  copyFileSync(FIXTURES.simple, other);
  process.env.PDF_INPUT_DIRS = inside;
  process.env.PDF_AGENT_STACK_CONFIG = join(root, 'no-such-config.json');
  const server = new McpServer({ name: 'argument-names-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'argument-names-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
  if (envBefore.inputs === undefined) delete process.env.PDF_INPUT_DIRS;
  else process.env.PDF_INPUT_DIRS = envBefore.inputs;
  if (envBefore.config === undefined) delete process.env.PDF_AGENT_STACK_CONFIG;
  else process.env.PDF_AGENT_STACK_CONFIG = envBefore.config;
});

describe('SPEC-READER-ARGUMENT-NAMES-001 引数の名前は camelCase で書く', () => {
  it('SPEC-READER-ARGUMENT-NAMES-001 tools/list に snake_case の引数が無い', async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      for (const key of Object.keys(tool.inputSchema.properties ?? {})) {
        expect(key, `${tool.name}.${key}`).not.toContain('_');
      }
    }
    const props = (name: string) =>
      Object.keys(tools.find((t) => t.name === name)?.inputSchema.properties ?? {});
    expect(props('read_text')).toEqual(expect.arrayContaining(['filePath', 'responseFormat']));
    expect(props('compare_structure')).toEqual(expect.arrayContaining(['filePath1', 'filePath2']));
  });

  it('SPEC-READER-ARGUMENT-NAMES-001 新しい名前で呼べる', async () => {
    const r = await call('get_page_count', { filePath: pdf, responseFormat: 'json' });
    expect(r.isError).toBe(false);
    expect(r.body.pageCount).toBeTypeOf('number');
    expect(r.body.scope).toBeDefined();
  });
});

describe('SPEC-READER-ARGUMENT-NAMES-002 0.38.0 までの名前だけを渡されたときは、新しい名前として受け付けて印を出す', () => {
  it('SPEC-READER-ARGUMENT-NAMES-002 旧名で呼ぶと結果は同じで、最後の項目に新しい名前がある', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const fresh = await call('get_page_count', { filePath: pdf, responseFormat: 'json' });
      const legacy = await call('get_page_count', { file_path: pdf, response_format: 'json' });
      expect(legacy.isError).toBe(false);
      expect(legacy.first).toBe(fresh.first);
      const note = legacy.content[legacy.content.length - 1]?.text ?? '';
      expect(legacy.content.length).toBeGreaterThan(1);
      for (const word of ['file_path', 'filePath', 'response_format', 'responseFormat']) {
        expect(note).toContain(word);
      }
      const logged = stderr.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(logged).toContain('get_page_count');
      expect(logged).toContain('file_path');
    } finally {
      stderr.mockRestore();
    }
  });

  it('SPEC-READER-ARGUMENT-NAMES-002 新しい名前で呼んだときは項目を足さない', async () => {
    const r = await call('get_page_count', { filePath: pdf });
    expect(r.isError).toBe(false);
    expect(r.content).toHaveLength(1);
  });
});

describe('SPEC-READER-ARGUMENT-NAMES-003 新しい名前と旧名を両方渡されたときは、値が同じなら受け付け、違えば断る', () => {
  it('SPEC-READER-ARGUMENT-NAMES-003 値が違えば CONFLICTING_ARGUMENTS で断る', async () => {
    const r = await call('get_page_count', { filePath: pdf, file_path: other });
    expect(r.isError).toBe(true);
    expect(r.body.code).toBe('INVALID_ARGUMENT');
    expect(r.body.retryable).toBe(true);
    expect(r.body.detail?.reason).toBe('CONFLICTING_ARGUMENTS');
    expect(r.body.detail?.argument).toBe('filePath');
    expect(r.body.detail?.legacyArgument).toBe('file_path');
  });

  it('SPEC-READER-ARGUMENT-NAMES-003 値が同じなら受け付ける', async () => {
    const r = await call('get_page_count', { filePath: pdf, file_path: pdf });
    expect(r.isError).toBe(false);
    const note = r.content[r.content.length - 1]?.text ?? '';
    expect(r.content.length).toBeGreaterThan(1);
    expect(note).toContain('file_path');
    expect(note).toContain('filePath');
  });
});

describe('SPEC-READER-ARGUMENT-NAMES-004 エラーと案内の文は、旧名で呼ばれたときも新しい名前を書く', () => {
  it('SPEC-READER-ARGUMENT-NAMES-004 旧名で呼んでも detail.argument は新しい名前', async () => {
    const r = await call('get_page_count', {
      file_path: join(root, 'elsewhere', 'x.pdf'),
      response_format: 'json',
    });
    expect(r.isError).toBe(true);
    expect(r.body.detail?.reason).toBe('OUTSIDE_LOCATIONS');
    expect(r.body.detail?.argument).toBe('filePath');
  });
});
