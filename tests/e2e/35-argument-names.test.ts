/**
 * 35 - 引数の名前を camelCase にする（pdf-agent-stack#75）
 *
 * 0.39.0 で新しい名前を公開し、0.39.0・0.40.0 は 0.38.0 までの名前も受け付けた。
 * 0.41.0 から旧名を断り、新しい名前を案内する（change `reject-legacy-arguments`）。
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
  copyFileSync(FIXTURES.simple, pdf);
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

describe('SPEC-READER-ARGUMENT-NAMES-005 0.38.0 までの名前を渡されたときは、ファイルを開かずに断り、新しい名前を案内する', () => {
  it('SPEC-READER-ARGUMENT-NAMES-005 旧名だけで呼ぶと RENAMED_ARGUMENT で断られる', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const r = await call('get_page_count', { file_path: pdf, response_format: 'json' });
      expect(r.isError).toBe(true);
      expect(r.body.code).toBe('INVALID_ARGUMENT');
      expect(r.body.retryable).toBe(true);
      expect(r.body.detail?.reason).toBe('RENAMED_ARGUMENT');
      expect(r.body.detail?.argument).toBe('filePath');
      expect(r.body.detail?.legacyArgument).toBe('file_path');
      for (const word of ['file_path', 'filePath', 'response_format', 'responseFormat']) {
        expect(String(r.body.error)).toContain(word);
      }
      expect(r.content).toHaveLength(1);
      const logged = stderr.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(logged).toContain('get_page_count');
      expect(logged).toContain('file_path');
    } finally {
      stderr.mockRestore();
    }
  });

  it('SPEC-READER-ARGUMENT-NAMES-005 新しい名前と旧名を同じ値で渡しても断られる', async () => {
    const r = await call('get_page_count', { filePath: pdf, file_path: pdf });
    expect(r.isError).toBe(true);
    expect(r.body.code).toBe('INVALID_ARGUMENT');
    expect(r.body.detail?.reason).toBe('RENAMED_ARGUMENT');
    expect(r.body.detail?.legacyArgument).toBe('file_path');
  });

  it('SPEC-READER-ARGUMENT-NAMES-005 next_actions の例は新しい名前でそのまま呼び直せる', async () => {
    const r = await call('get_page_count', { file_path: pdf, response_format: 'json' });
    const actions = r.body.next_actions as Array<{ example?: Record<string, unknown> }>;
    const example = actions?.[0]?.example ?? {};
    expect(Object.keys(example).sort()).toEqual(['filePath', 'responseFormat']);
    const again = await call('get_page_count', example);
    expect(again.isError).toBe(false);
    expect(again.body.pageCount).toBeTypeOf('number');
    expect(again.body.scope).toBeDefined();
  });

  it('SPEC-READER-ARGUMENT-NAMES-005 存在しないファイルを旧名で渡しても、ファイルの検査より先に断る', async () => {
    const r = await call('get_page_count', { file_path: join(inside, 'no-such.pdf') });
    expect(r.isError).toBe(true);
    expect(r.body.detail?.reason).toBe('RENAMED_ARGUMENT');
    expect(r.body.code).not.toBe('DOC_NOT_FOUND');
  });
});

describe('SPEC-READER-ARGUMENT-NAMES-004 エラーと案内の文は、旧名で呼ばれたときも新しい名前を書く', () => {
  it('SPEC-READER-ARGUMENT-NAMES-004 旧名で呼んでも detail.argument は新しい名前', async () => {
    const r = await call('get_page_count', {
      file_path: join(root, 'elsewhere', 'x.pdf'),
      response_format: 'json',
    });
    expect(r.isError).toBe(true);
    expect(r.body.detail?.reason).toBe('RENAMED_ARGUMENT');
    expect(r.body.detail?.argument).toBe('filePath');
  });
});
