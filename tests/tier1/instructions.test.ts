/**
 * pdf-agent-stack#65・#66・pdf-reader-mcp#84: ホストは instructions とツールの説明文を
 * 先頭 2,033 文字で切ることがある（Grok Build 1.0.104 の実測）。守らせたい文と引数の説明が
 * その範囲に入っていることを、tools/list と initialize の実応答で固定する。
 */

import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { INSTRUCTIONS } from '../../src/instructions.js';
import { locationsNotice } from '../../src/services/locations.js';
import { registerAllTools } from '../../src/tools/index.js';

const HOST_LIMIT = 2033;

let instructions: string;
let tools: { name: string; description?: string }[];

beforeAll(async () => {
  const notice = locationsNotice({
    inputDirs: [],
    ignored: [],
    configPath: '/home/someone/.config/pdf-agent-stack/config.json',
    legacy: [],
  });
  const server = new McpServer(
    { name: 'instructions-test', version: '0' },
    { instructions: notice + INSTRUCTIONS },
  );
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'instructions-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  instructions = client.getInstructions() ?? '';
  tools = (await client.listTools()).tools;
});

describe('先頭 2,033 文字に入れる文', () => {
  it('instructions の規則は、未設定の案内を前に置いても先頭 2,033 文字に入る', () => {
    expect(instructions.startsWith('IMPORTANT — NOT CONFIGURED')).toBe(true);
    const head = instructions.slice(0, HOST_LIMIT);
    for (const phrase of [
      'OBSERVES',
      'never as a verdict',
      'null means "not read"',
      'never on its own evidence that a page has no text',
      'Cryptographic validity is pdf-verify-mcp',
      'No conformance pass/fail',
      'OUTSIDE_LOCATIONS',
      'branch on code',
      'Every tool is read-only',
    ]) {
      expect(head, phrase).toContain(phrase);
    }
  });

  it('どのツールも、用途の 1 段落と Args の節が先頭 2,033 文字に入る', () => {
    expect(tools.length).toBe(20);
    for (const tool of tools) {
      const description = tool.description ?? '';
      const args = description.indexOf('\n\nArgs:\n');
      expect(args, tool.name).toBeGreaterThan(0);
      expect(description.slice(0, args), tool.name).not.toContain('\n\n');
      const argsEnd = description.indexOf('\n\n', args + 2);
      expect(argsEnd === -1 ? description.length : argsEnd, tool.name).toBeLessThanOrEqual(
        HOST_LIMIT,
      );
    }
  });

  it('inspect_catalog は書き出しで添付（attachments・embedded files）を名指す（#84）', () => {
    const description = tools.find((t) => t.name === 'inspect_catalog')?.description ?? '';
    const lead = description.slice(0, description.indexOf('\n\n'));
    expect(lead).toContain('attachments');
    expect(lead).toContain('embedded files');
    expect(lead).toContain('/AFRelationship');
  });

  it('summarize と read_url の説明文は、ほかのツールの名前を列挙しない（#65）', () => {
    const others = [
      'read_text',
      'search_text',
      'render_page',
      'extract_tables',
      'extract_structured_text',
      'inspect_structure',
    ];
    for (const name of ['summarize', 'read_url']) {
      const description = tools.find((t) => t.name === name)?.description ?? '';
      for (const other of others) {
        expect(description, `${name} → ${other}`).not.toContain(other);
      }
    }
  });
});
