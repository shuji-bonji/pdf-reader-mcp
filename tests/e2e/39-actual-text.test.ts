/**
 * 39 - 構造要素の /ActualText（ISO 32000-2 §14.9.4）を、pages を渡したときは親ツリー（§14.7.5.4）から引く（#77 段 1）
 *
 * 0.40.0 までは、pages で 1 ページだけを頼んでも構造木を全体にわたって歩いていた。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractTextWithScope, searchText } from '../../src/services/pdfjs-service.js';
import { registerAllTools } from '../../src/tools/index.js';
import { actualTextSpecimen, type Specimen, type SpecimenPage } from './actual-text-specimens.js';

const dir = mkdtempSync(join(tmpdir(), 'actual-text-'));
const write = (name: string, spec: Specimen): string => {
  const path = join(dir, `${name}.pdf`);
  writeFileSync(path, actualTextSpecimen(spec));
  return path;
};

/** 3 ページ。各ページの MCID 0 の内容に /ActualText を持つ構造要素がある */
const threePages: Specimen = {
  pages: [1, 2, 3].map((n) => ({ items: [{ text: `glyph${n}`, elem: `e${n}` }] })),
  elems: { e1: { actualText: 'repl1' }, e2: { actualText: 'repl2' }, e3: { actualText: 'repl3' } },
};

const files: Record<string, string> = {};
let client: Client;

beforeAll(async () => {
  files.nested = write('nested', {
    pages: [{ items: [{ text: 'abc', elem: 'inner' }] }],
    elems: { outer: { actualText: 'outer' }, inner: { parent: 'outer', actualText: 'inner' } },
  });
  files.three = write('three', threePages);
  // 2 ページ目の MCID 1（ActualText を持つ e3）の項目が親ツリーの配列に無い
  files.missing = write('missing', {
    pages: [
      { items: [{ text: 'one', elem: 'e1' }] },
      {
        items: [
          { text: 'two', elem: 'e2' },
          { text: 'three', elem: 'e3' },
        ],
      },
    ],
    elems: { e1: {}, e2: {}, e3: { actualText: 'THREE' } },
    parentTree: { 0: ['e1'], 1: ['e2'] },
  });
  const many: SpecimenPage[] = Array.from({ length: 101 }, (_, i) => ({
    items: [{ text: `p${i + 1}`, elem: `e${i + 1}` }],
  }));
  files.many = write('many', {
    pages: many,
    elems: Object.fromEntries(many.map((_, i) => [`e${i + 1}`, {}])),
  });
  files.untagged = write('untagged', {
    pages: [{ items: [{ text: 'plain', elem: 'x' }] }],
    elems: {},
    untagged: true,
  });
  files.noParentTree = write('no-parent-tree', { ...threePages, parentTree: null });
  files.noStructParents = write('no-struct-parents', {
    ...threePages,
    pages: threePages.pages.map((p, i) => (i === 1 ? { ...p, structParents: null } : p)),
  });
  files.brokenChain = write('broken-chain', {
    ...threePages,
    elems: { ...threePages.elems, e2: { actualText: 'repl2', noP: true } },
  });
  files.formWithout = write('form-without', {
    pages: [
      { items: [{ text: 'a', elem: 'e1' }] },
      {
        items: [{ text: 'b', elem: 'e2' }],
        form: { items: [{ text: 'f', elem: 'e3' }], structParents: null },
      },
    ],
    elems: { e1: {}, e2: {}, e3: { actualText: 'F' } },
  });
  files.formWith = write('form-with', {
    pages: [
      { items: [{ text: 'a', elem: 'e1' }] },
      {
        items: [{ text: 'b', elem: 'e2' }],
        form: { items: [{ text: 'f', elem: 'e3' }], structParents: 5 },
      },
    ],
    elems: { e1: {}, e2: {}, e3: { actualText: 'F' } },
  });

  const server = new McpServer({ name: 'actual-text-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'actual-text-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

const textOf = async (file: string, pages?: string) => {
  const result = await extractTextWithScope(file, pages);
  return { text: result.pages.map((p) => p.text).join('\n'), scope: result.actualText };
};

describe('SPEC-READER-ACTUAL-TEXT-001 構造要素の /ActualText は、子孫の内容をまとめて置き換え、入れ子では最も外側を使う', () => {
  it('SPEC-READER-ACTUAL-TEXT-001 外側の要素の ActualText が内側より優先される', async () => {
    for (const pages of [undefined, '1']) {
      const { text } = await textOf(files.nested, pages);
      expect(text).toContain('outer');
      expect(text).not.toContain('inner');
      expect(text).not.toContain('abc');
    }
  });
});

describe('SPEC-READER-ACTUAL-TEXT-002 pages を渡したときは、範囲のページの分だけ親ツリーから対応表を作る', () => {
  it('SPEC-READER-ACTUAL-TEXT-002 範囲のページだけを親ツリーから引いても、返す文字は全体を歩いたときと同じ', async () => {
    const ranged = await textOf(files.three, '2');
    expect(ranged.text).toContain('repl2');
    expect(ranged.text).not.toContain('glyph2');
    expect(ranged.scope).toEqual({ method: 'parentTree' });
    const whole = await extractTextWithScope(files.three);
    expect(ranged.text).toBe(whole.pages[1].text);
  });

  it('フォーム XObject が /StructParents を持てば、その配列からも引く', async () => {
    const ranged = await textOf(files.formWith, '2');
    expect(ranged.scope).toEqual({ method: 'parentTree' });
    const whole = await extractTextWithScope(files.formWith);
    expect(ranged.text).toBe(whole.pages[1].text);
  });
});

describe('SPEC-READER-ACTUAL-TEXT-003 親ツリーから作った表が全体を歩いた結果と違う恐れがあるときは、全体を歩く', () => {
  it('SPEC-READER-ACTUAL-TEXT-003 親ツリーの配列に MCID の項目が無いページがあると、全体を歩く', async () => {
    const ranged = await textOf(files.missing, '2');
    expect(ranged.scope).toEqual({ method: 'fullWalk', reason: 'MCID_NOT_IN_PARENT_TREE' });
    expect(ranged.text).toContain('THREE');
    const whole = await extractTextWithScope(files.missing);
    expect(ranged.text).toBe(whole.pages[1].text);
  });

  it('SPEC-READER-ACTUAL-TEXT-003 範囲が 100 ページを超えると全体を歩く', async () => {
    const { scope } = await textOf(files.many, '1-101');
    expect(scope).toEqual({ method: 'fullWalk', reason: 'RANGE_TOO_WIDE' });
    expect((await textOf(files.many, '1-100')).scope).toEqual({ method: 'parentTree' });
  });

  it('構造木の根に ParentTree が無いと NO_PARENT_TREE', async () => {
    const ranged = await textOf(files.noParentTree, '2');
    expect(ranged.scope).toEqual({ method: 'fullWalk', reason: 'NO_PARENT_TREE' });
    expect(ranged.text).toContain('repl2');
  });

  it('MCID を持つのに StructParents の無いページがあると PAGE_WITHOUT_STRUCT_PARENTS', async () => {
    const ranged = await textOf(files.noStructParents, '2');
    expect(ranged.scope).toEqual({ method: 'fullWalk', reason: 'PAGE_WITHOUT_STRUCT_PARENTS' });
    expect(ranged.text).toContain('repl2');
  });

  it('P を辿って構造木の根に着かないと PARENT_CHAIN_BROKEN', async () => {
    const ranged = await textOf(files.brokenChain, '2');
    expect(ranged.scope).toEqual({ method: 'fullWalk', reason: 'PARENT_CHAIN_BROKEN' });
    expect(ranged.text).toContain('repl2');
  });

  it('MCID を持つのに StructParents の無いフォーム XObject があると XOBJECT_WITHOUT_STRUCT_PARENTS', async () => {
    const ranged = await textOf(files.formWithout, '2');
    expect(ranged.scope).toEqual({ method: 'fullWalk', reason: 'XOBJECT_WITHOUT_STRUCT_PARENTS' });
    const whole = await extractTextWithScope(files.formWithout);
    expect(ranged.text).toBe(whole.pages[1].text);
  });
});

describe('SPEC-READER-ACTUAL-TEXT-004 /ActualText の表をどう作ったかを scope.actualText に書く', () => {
  it('SPEC-READER-ACTUAL-TEXT-004 pages を渡さないときは fullWalk で reason が無い', async () => {
    const result = await client.callTool({
      name: 'read_text',
      arguments: { filePath: files.three, responseFormat: 'json' },
    });
    const body = JSON.parse((result.content as Array<{ text: string }>)[0].text);
    expect(body.scope.actualText).toEqual({ method: 'fullWalk' });
  });

  it('SPEC-READER-ACTUAL-TEXT-004 構造木の根が無い文書は none', async () => {
    const result = await client.callTool({
      name: 'search_text',
      arguments: { filePath: files.untagged, query: 'plain', responseFormat: 'json' },
    });
    const body = JSON.parse((result.content as Array<{ text: string }>)[0].text);
    expect(body.scope.actualText).toEqual({ method: 'none' });
    expect(body.totalMatches).toBe(1);
  });

  it('search_text も pages を渡せば parentTree', async () => {
    const result = await searchText(files.three, 'repl2', 20, '2');
    expect(result.actualText).toEqual({ method: 'parentTree' });
    expect(result.matches).toHaveLength(1);
  });

  it('Markdown の「Scope of this reading」に同じことを 1 行で書く', async () => {
    const result = await client.callTool({
      name: 'read_text',
      arguments: { filePath: files.missing, pages: '2' },
    });
    const text = (result.content as Array<{ text: string }>)[0].text;
    const scopePart = text.slice(0, text.indexOf('## ', 5));
    expect(scopePart).toContain('/ActualText');
    expect(scopePart).toContain('fullWalk');
    expect(scopePart).toContain('MCID_NOT_IN_PARENT_TREE');
  });
});
