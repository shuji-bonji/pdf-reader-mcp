/**
 * 49 - 途中で切れたファイルで、構造木を読み切れなかったことを「無い」と分けて返す（#148）
 *
 * openspec/specs の inspect-tags 005・extract-tables 004・extract-structured-text 007
 * （変更 cut-file-reads）。途中で切れたファイル（`startxref` が無い）は、相互参照表を作り直して読む。
 * 0.48.x までは、構造木の根より前で切れたタグ付き文書に、`inspect_tags` が
 * `scope.structureTree.status: "read"`・`totalElements: 0`、`extract_tables` が `isTagged: false`・
 * "Document is not tagged." と答えていた。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { taggedPdf } from './consistent-truncation-specimens.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

let client: Client;
const files = { whole: '', beforeRoot: '', midTree: '', afterTree: '' };

async function call(name: string, filePath: string): Promise<{ isError: boolean; body: Body }> {
  const result = (await client.callTool({
    name,
    arguments: { filePath, responseFormat: 'json' },
  })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return { isError: result.isError === true, body: JSON.parse(text) };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-cut-'));
  // 2 ページ。各ページに段落 3 と、2 行 3 列の表 1 つ。オブジェクトは番号の順に並ぶ:
  // 1 catalog、2 ページの木、3 構造木の根、4 Document、…、7 以降がページごとの要素
  const whole = Buffer.from(taggedPdf({ pages: 2, paragraphsPerPage: 3, tableRowsPerPage: 2 }));
  const text = whole.toString('latin1');
  const at = (needle: string) => {
    const i = text.indexOf(needle);
    expect(i).toBeGreaterThan(0);
    return i;
  };
  files.whole = join(dir, 'whole.pdf');
  files.beforeRoot = join(dir, 'before-root.pdf');
  files.midTree = join(dir, 'mid-tree.pdf');
  files.afterTree = join(dir, 'after-tree.pdf');
  writeFileSync(files.whole, whole);
  // catalog（1 番）の後・構造木の根（3 番）の前
  writeFileSync(files.beforeRoot, whole.subarray(0, at('\n3 0 obj') + 1));
  // 根と Document はあるが、2 ページ目の要素が無い
  writeFileSync(files.midTree, whole.subarray(0, Math.floor(at('\nxref') * 0.6)));
  // オブジェクトは全部あるが、相互参照表・trailer・startxref が無い
  writeFileSync(files.afterTree, whole.subarray(0, at('\nxref') + 1));

  const server = new McpServer({ name: 'reader-cut', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'reader-cut', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('49 - cut file reads', () => {
  it('SPEC-READER-INSPECT-TAGS-005 構造木の根より前で切れたタグ付き文書は、木と数を返さない', async () => {
    const { isError, body } = await call('inspect_tags', files.beforeRoot);
    expect(isError).toBe(false);
    expect(body.isTagged).toBe(true);
    expect(body.rootTag).toBeNull();
    expect(body.totalElements).toBeNull();
    expect(body.maxDepth).toBeNull();
    expect(body.roleCounts).toBeNull();
    expect(body.scope.structureTree.status).toBe('failed');
    expect(body.scope.structureTree.code).toBe('INVALID_PDF');
    expect(body.scope.structureTree.missingObjects).toEqual([3]);
    expect(body.note).toContain('not a document without structure elements');
  });

  it('SPEC-READER-INSPECT-TAGS-005 木の途中で切れた文書も、欠けた木を返さない', async () => {
    const { body } = await call('inspect_tags', files.midTree);
    expect(body.totalElements).toBeNull();
    expect(body.scope.structureTree.status).toBe('failed');
    const missing: number[] = body.scope.structureTree.missingObjects;
    expect(missing.length).toBeGreaterThan(0);
    expect(missing).toEqual([...missing].sort((a, b) => a - b));
  });

  it('SPEC-READER-INSPECT-TAGS-005 構造木がすべてファイルにある切れた文書は、切る前と同じ数を返す', async () => {
    const whole = (await call('inspect_tags', files.whole)).body;
    const { body } = await call('inspect_tags', files.afterTree);
    expect(body.scope.structureTree).toEqual({ status: 'read' });
    expect(body.totalElements).toBe(whole.totalElements);
    expect(body.roleCounts).toEqual(whole.roleCounts);
  });

  it('SPEC-READER-EXTRACT-TABLES-004 構造木の根より前で切れたタグ付き文書に、タグが無いとも表が 0 個とも答えない', async () => {
    const { isError, body } = await call('extract_tables', files.beforeRoot);
    if (isError) {
      expect(body.code).toBe('INVALID_PDF');
      return;
    }
    expect(body.isTagged).toBe(true);
    expect(body.tables).toBeNull();
    expect(body.totalTables).toBeNull();
    expect(body.note).toContain('not a document without structure elements or tables');
  });

  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-007 構造木の根より前で切れたタグ付き文書に、空の elements を返さない', async () => {
    const { isError, body } = await call('extract_structured_text', files.beforeRoot);
    if (isError) {
      expect(body.code).toBe('INVALID_PDF');
      return;
    }
    expect(body.elements).toBeNull();
    expect(body.scope.textExtraction.status).toBe('failed');
    expect(body.scope.textExtraction.code).toBe('INVALID_PDF');
  });
});
