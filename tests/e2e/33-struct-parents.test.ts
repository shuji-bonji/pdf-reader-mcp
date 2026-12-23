/**
 * 33 - 親ツリーの形と、StructParents・StructParent を持つオブジェクトの数（#87）
 *
 * openspec/specs/inspect-struct-parents の 001〜008 と、inspect-tags の 003。
 * 0.35.2 までは、親ツリーの項目がほぼ全部消えたファイルでも、どのツールの応答も変わらなかった。
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { LOCKED_TAGGED_TABLE } from './locked-specimens.js';
import {
  ANNOTATION_NOT_ON_A_PAGE,
  CUT_AFTER_ANNOTATION,
  CUT_BEFORE_ANNOTATION,
  KIDS_TREE,
  NESTED_XOBJECTS,
  NO_PARENT_TREE,
  SHARED_KEY,
  SINGLE_ENTRY_TREE,
  UNTAGGED,
} from './struct-parents-specimens.js';

let client: Client;
const paths: Record<string, string> = {};

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

async function call(
  name: string,
  file: string,
  format: 'json' | 'markdown' = 'json',
): Promise<{ isError: boolean; text: string; body: Body }> {
  const result = (await client.callTool({
    name,
    arguments: { filePath: paths[file], responseFormat: format },
  })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { isError: result.isError === true, text, body };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'struct-parents-'));
  const specimens: Record<string, Uint8Array> = {
    kids: KIDS_TREE,
    single: SINGLE_ENTRY_TREE,
    noTree: NO_PARENT_TREE,
    xobjects: NESTED_XOBJECTS,
    shared: SHARED_KEY,
    orphan: ANNOTATION_NOT_ON_A_PAGE,
    untagged: UNTAGGED,
    locked: Buffer.from(LOCKED_TAGGED_TABLE.base64, 'base64'),
    cutBefore: CUT_BEFORE_ANNOTATION,
    cutAfter: CUT_AFTER_ANNOTATION,
  };
  for (const [name, bytes] of Object.entries(specimens)) {
    paths[name] = join(dir, `${name}.pdf`);
    writeFileSync(paths[name], bytes);
  }
  const server = new McpServer({ name: 'struct-parents-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'struct-parents-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('33 - inspect_struct_parents', () => {
  it('SPEC-READER-INSPECT-STRUCT-PARENTS-001 Kids を持つ親ツリーの形を返す', async () => {
    const res = await call('inspect_struct_parents', 'kids');
    expect(res.isError).toBe(false);
    expect(res.body.structTreeRoot).toBe(true);
    expect(res.body.parentTree).toMatchObject({
      present: true,
      nodes: 3,
      leaves: 2,
      entries: 5,
      leastKey: 0,
      greatestKey: 4,
      nextKey: 5,
    });
    expect(res.body.parentTree.anomalies.total).toBe(0);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-001 根に Nums が 1 項目だけの親ツリー', async () => {
    const res = await call('inspect_struct_parents', 'single');
    expect(res.body.parentTree).toMatchObject({ entries: 1, leastKey: 7, greatestKey: 7 });
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-001 ParentTreeNextKey が無い', async () => {
    const res = await call('inspect_struct_parents', 'single');
    expect(res.body.parentTree.nextKey).toBeNull();
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-002 鍵がすべて親ツリーにある', async () => {
    const res = await call('inspect_struct_parents', 'kids');
    expect(res.body.holders.pages).toEqual({ withStructParents: 2, keyNotInParentTree: 0 });
    expect(res.body.holders.annotations).toEqual({ withStructParent: 1, keyNotInParentTree: 0 });
    expect(res.body.holders.withBothEntries).toBe(0);
    expect(res.body.examples).toEqual([]);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-002 親ツリーの項目が消えている', async () => {
    const res = await call('inspect_struct_parents', 'single');
    expect(res.body.holders.pages.keyNotInParentTree).toBe(2);
    expect(res.body.holders.annotations.keyNotInParentTree).toBe(1);
    expect(res.body.examples).toHaveLength(3);
    expect(res.body.examples[0]).toMatchObject({ kind: 'page', page: 1, objectNumber: 5, key: 0 });
    expect(res.body.examples.map((e: Body) => e.kind).sort()).toEqual([
      'annotation',
      'page',
      'page',
    ]);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-002 StructParents を持つフォーム XObject を数える', async () => {
    const res = await call('inspect_struct_parents', 'xobjects');
    expect(res.body.holders.xobjects.withStructParents).toBe(1);
    expect(res.body.holders.xobjects.keyNotInParentTree).toBe(0);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-002 フォーム XObject の中のリソースの XObject も数える', async () => {
    const res = await call('inspect_struct_parents', 'xobjects');
    expect(res.body.holders.xobjects.withStructParent).toBe(1);
    expect(res.body.holders.xobjects.walked).toBe(2);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-003 2 つの注釈が同じ鍵を持つ', async () => {
    const res = await call('inspect_struct_parents', 'shared');
    expect(res.body.keysHeldByMoreThanOneObject).toBe(1);
    expect((await call('inspect_struct_parents', 'kids')).body.keysHeldByMoreThanOneObject).toBe(0);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-004 項目が消えていても合否の語を書かない', async () => {
    const json = await call('inspect_struct_parents', 'single');
    const markdown = await call('inspect_struct_parents', 'single', 'markdown');
    for (const text of [json.text, markdown.text]) {
      expect(text).not.toMatch(/invalid|broken|non-compliant|violation/i);
      expect(text).toContain('pdf-verify-mcp');
    }
    expect(markdown.isError).toBe(false);
    expect(markdown.text).toMatch(/not in the parent tree/i);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-005 鍵を導けない文書', async () => {
    const res = await call('inspect_struct_parents', 'locked');
    expect(res.isError).toBe(false);
    expect(res.body.structTreeRoot).toBeNull();
    expect(res.body.parentTree.entries).toBeNull();
    expect(res.body.holders.pages.withStructParents).toBeNull();
    expect(res.body.note).toMatch(/could not be derived/);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-005 タグの無い文書', async () => {
    const res = await call('inspect_struct_parents', 'untagged');
    expect(res.isError).toBe(false);
    expect(res.body.structTreeRoot).toBe(false);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-005 根に ParentTree が無い', async () => {
    const res = await call('inspect_struct_parents', 'noTree');
    expect(res.body.structTreeRoot).toBe(true);
    expect(res.body.parentTree.present).toBe(false);
    expect(res.body.holders.pages).toEqual({ withStructParents: 1, keyNotInParentTree: 1 });
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-006 どのページの Annots にも無い注釈は数えない', async () => {
    const res = await call('inspect_struct_parents', 'orphan');
    expect(res.body.holders.annotations.withStructParent).toBe(1);
    expect(res.body.scope.notWalked.join(' ')).toMatch(/no page refers to/);
    expect(res.body.scope.walked.join(' ')).toMatch(/Annots/);
    expect(res.body.scope.pagesWalked).toBe(1);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-007 ページの Annots が指す注釈の前で切れたファイル', async () => {
    const res = await call('inspect_struct_parents', 'cutBefore');
    expect(res.isError).toBe(false);
    expect(res.body.structTreeRoot).toBe(true);
    expect(res.body.holders.annotations.withStructParent).toBeNull();
    expect(res.body.holders.pages.withStructParents).toBeNull();
    expect(res.body.parentTree.entries).toBeNull();
    expect(res.body.keysHeldByMoreThanOneObject).toBeNull();
    expect(res.body.examples).toEqual([]);
    expect(res.body.scope.structParents).toMatchObject({
      status: 'failed',
      code: 'INVALID_PDF',
      missingObjects: [20],
    });
    expect(res.body.note).toMatch(/not a document whose/);
    const md = await call('inspect_struct_parents', 'cutBefore', 'markdown');
    expect(md.text).toContain('20');
    expect(md.text).not.toMatch(/\| null \|/);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-008 相互参照表の読めるタグ付き PDF', async () => {
    const res = await call('inspect_struct_parents', 'kids');
    expect(res.body.scope.structParents).toEqual({ status: 'read' });
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-008 欠けた参照先の無い、切れたファイル', async () => {
    const res = await call('inspect_struct_parents', 'cutAfter');
    expect(res.body.scope.structParents).toEqual({ status: 'read' });
    expect(res.body.holders.annotations.withStructParent).toBe(1);
    expect(res.body.parentTree.entries).toBe(3);
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-008 鍵を導けない文書', async () => {
    const res = await call('inspect_struct_parents', 'locked');
    expect(res.body.scope.structParents).toMatchObject({ status: 'failed', code: 'ENCRYPTED_PDF' });
  });
});

describe('33 - inspect_tags が親ツリーを読むツールへの行き先を返す', () => {
  it('SPEC-READER-INSPECT-TAGS-003 タグ付きの文書では next に行き先がある', async () => {
    const res = await call('inspect_tags', 'kids');
    const hits = (res.body.next as string[]).filter((line) =>
      line.startsWith('inspect_struct_parents'),
    );
    expect(hits).toHaveLength(1);
  });

  it('SPEC-READER-INSPECT-TAGS-003 タグの無い文書では行き先が無い', async () => {
    const res = await call('inspect_tags', 'untagged');
    expect(JSON.stringify(res.body.next ?? [])).not.toContain('inspect_struct_parents');
    const locked = await call('inspect_tags', 'locked');
    expect(JSON.stringify(locked.body.next ?? [])).not.toContain('inspect_struct_parents');
  });

  it('SPEC-READER-INSPECT-TAGS-003 markdown でも行き先を書く', async () => {
    const res = await call('inspect_tags', 'kids', 'markdown');
    expect(res.text).toContain('inspect_struct_parents');
  });
});
