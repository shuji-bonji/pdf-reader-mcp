/**
 * 37 - 「どこまで返したか」「どこまで読んだか」をツールの間で揃える（#85）
 *
 * openspec/specs/response-limit の 005、inspect-catalog の 004、inspect-annotations の 003、
 * inspect-tags の 004。0.39.0 までは次のとおり食い違っていた。
 *
 * - inspect_catalog: 文字数の上限でしおりを切っても `outlines.truncated` は false
 * - inspect_annotations: `truncation.omittedPages` はあるが `scope` が無い
 * - extract_structured_text: `roles` を渡さないと、切っても `omittedPages` が出ない
 * - inspect_tags: `scope` が無い
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARACTER_LIMIT } from '../../src/constants.js';
import { registerAllTools } from '../../src/tools/index.js';
import { annotatedPdf, taggedPdf } from './consistent-truncation-specimens.js';
import { LOCKED_TAGGED_TABLE } from './locked-specimens.js';
import {
  createLongResponseSpecimens,
  type LongResponseSpecimens,
} from './long-response-specimens.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

let client: Client;
let long: LongResponseSpecimens;
let tagged = '';
let paragraphsOnly = '';
let annotated = '';
let locked = '';

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return { isError: result.isError === true, text };
}

async function json(name: string, args: Record<string, unknown>): Promise<Body> {
  const { isError, text } = await call(name, { ...args, responseFormat: 'json' });
  expect(isError).toBe(false);
  expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
  return JSON.parse(text);
}

/** "4-40" や "3,5-7" をページ番号の配列にする */
function pagesOf(range: string): number[] {
  return range.split(',').flatMap((part) => {
    const [a, b] = part.split('-').map(Number);
    return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
}

beforeAll(async () => {
  long = await createLongResponseSpecimens();
  const dir = mkdtempSync(join(tmpdir(), 'reader-85-'));
  tagged = join(dir, 'tagged-40.pdf');
  paragraphsOnly = join(dir, 'paragraphs-40.pdf');
  annotated = join(dir, 'annotated-40.pdf');
  locked = join(dir, LOCKED_TAGGED_TABLE.name);
  // 40 ページ。各ページに段落 15 と、8 行 3 列の表 1 つ
  writeFileSync(tagged, taggedPdf({ pages: 40, paragraphsPerPage: 15, tableRowsPerPage: 8 }));
  writeFileSync(
    paragraphsOnly,
    taggedPdf({ pages: 40, paragraphsPerPage: 20, tableRowsPerPage: 0 }),
  );
  // 40 ページ。各ページにリンク注釈 20（計 800）
  writeFileSync(annotated, annotatedPdf({ pages: 40, linksPerPage: 20 }));
  writeFileSync(locked, Buffer.from(LOCKED_TAGGED_TABLE.base64, 'base64'));
  const server = new McpServer({ name: 'reader-85', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'reader-85', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('37 - consistent truncation and scope', () => {
  it('SPEC-READER-INSPECT-CATALOG-004 応答の上限でしおりを切ると outlines.truncated も true にし、次の outlineStart を書く', async () => {
    const body = await json('inspect_catalog', {
      filePath: long.manyBookmarks,
      maxOutlineItems: 500,
    });
    expect(body.truncation.truncated).toBe(true);
    expect(body.truncation.path).toBe('outlines.items');
    expect(body.outlines.truncated).toBe(true);
    expect(body.outlines.items).toHaveLength(body.truncation.returned);
    expect(body.outlines.nextOutlineStart).toBe(body.outlines.start + body.truncation.returned);
    // 書いた outlineStart を渡すと、返していなかった次の項目から返る
    const rest = await json('inspect_catalog', {
      filePath: long.manyBookmarks,
      maxOutlineItems: 500,
      outlineStart: body.outlines.nextOutlineStart,
    });
    const last = body.outlines.items[body.outlines.items.length - 1].title;
    const n = Number(/Chapter (\d+) /.exec(last)?.[1]);
    expect(rest.outlines.items[0].title).toContain(`Chapter ${n + 1} `);
  });

  it('SPEC-READER-INSPECT-CATALOG-004 maxOutlineItems で切ったときも次の outlineStart を書き、切らなかったときは書かない', async () => {
    const cut = await json('inspect_catalog', {
      filePath: long.manyBookmarks,
      maxOutlineItems: 10,
    });
    expect(cut.truncation).toBeUndefined();
    expect(cut.outlines.truncated).toBe(true);
    expect(cut.outlines.nextOutlineStart).toBe(cut.outlines.start + 10);
    const all = await json('inspect_catalog', {
      filePath: long.manyBookmarks,
      maxOutlineItems: 100,
      outlineStart: 350,
    });
    expect(all.outlines.truncated).toBe(false);
    expect(all.outlines.nextOutlineStart).toBeUndefined();
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-003 切れた応答: scope.annotations は read、scope.notReturnedPages は truncation.omittedPages と同じ', async () => {
    const body = await json('inspect_annotations', { filePath: annotated });
    expect(body.truncation.truncated).toBe(true);
    expect(body.scope.annotations).toEqual({ status: 'read' });
    expect(body.scope.pagesRead).toBe('1-40');
    expect(body.truncation.omittedPages).toBeDefined();
    expect(body.scope.notReturnedPages).toBe(body.truncation.omittedPages);
    // scope は応答の先頭に置く（切ったときは truncation の次）
    expect(Object.keys(body).filter((k) => k !== 'truncation')[0]).toBe('scope');
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-003 切れない応答にも scope があり、pages に渡した範囲を pagesRead に書く', async () => {
    const body = await json('inspect_annotations', { filePath: annotated, pages: '3,5-6' });
    expect(body.truncation).toBeUndefined();
    expect(body.scope.annotations).toEqual({ status: 'read' });
    expect(body.scope.pagesRead).toBe('3,5-6');
    expect(body.scope.notReturnedPages).toBeUndefined();
    const md = await call('inspect_annotations', { filePath: annotated, pages: '3,5-6' });
    expect(md.text).toContain('## Scope of this reading');
    expect(md.text).toContain('- Annotations: done');
    expect(md.text).toContain('- Pages read: 3,5-6');
  });

  it('SPEC-READER-RESPONSE-LIMIT-005 roles なしの extract_structured_text が切れると omittedPages と scope.notReturnedPages を返す', async () => {
    const body = await json('extract_structured_text', { filePath: paragraphsOnly });
    expect(body.truncation.truncated).toBe(true);
    expect(body.truncation.path).toBe('elements');
    expect(body.truncation.omittedPages).toBeDefined();
    expect(body.scope.notReturnedPages).toBe(body.truncation.omittedPages);
    // 返さなかったページの要素は、返した要素の中に 1 つも無い
    const omitted = new Set(pagesOf(body.truncation.omittedPages));
    const returnedLeafPages = body.elements
      .filter((e: Body) => e.role !== 'Document')
      .flatMap((e: Body) => e.pages ?? (e.page !== undefined ? [e.page] : []));
    expect(returnedLeafPages.length).toBeGreaterThan(0);
    for (const p of returnedLeafPages) expect(omitted.has(p)).toBe(false);
    // 書いた範囲を pages に渡すと、その最初のページの要素から返る
    const rest = await json('extract_structured_text', {
      filePath: paragraphsOnly,
      pages: body.truncation.omittedPages,
    });
    const first = Math.min(...omitted);
    const texts = rest.elements.map((e: Body) => e.text ?? '').join('\n');
    expect(texts).toContain(`p${first} para 1 `);
  });

  it('SPEC-READER-RESPONSE-LIMIT-005 roles の有無で omittedPages と scope.notReturnedPages の有無が変わらない', async () => {
    for (const roles of [undefined, ['P']]) {
      const body = await json('extract_structured_text', {
        filePath: paragraphsOnly,
        ...(roles ? { roles } : {}),
      });
      expect(body.truncation.truncated).toBe(true);
      expect(typeof body.truncation.omittedPages).toBe('string');
      expect(body.scope.notReturnedPages).toBe(body.truncation.omittedPages);
    }
  });

  it('SPEC-READER-INSPECT-TAGS-004 タグ付きの文書: scope.structureTree は read', async () => {
    const body = await json('inspect_tags', { filePath: paragraphsOnly });
    expect(body.scope.structureTree).toEqual({ status: 'read' });
    expect(Object.keys(body).filter((k) => k !== 'truncation')[0]).toBe('scope');
    const md = await call('inspect_tags', { filePath: paragraphsOnly });
    expect(md.text).toContain('## Scope of this reading');
    expect(md.text).toContain('- Structure tree: done');
  });

  it('SPEC-READER-INSPECT-TAGS-004 鍵を導けない文書: scope.structureTree は failed と理由', async () => {
    const body = await json('inspect_tags', { filePath: locked });
    expect(body.isTagged).toBeNull();
    expect(body.scope.structureTree.status).toBe('failed');
    expect(typeof body.scope.structureTree.code).toBe('string');
    expect(body.scope.structureTree.reason).toMatch(/password-protected/);
    const md = await call('inspect_tags', { filePath: locked });
    expect(md.text).toContain('- Structure tree: NOT DONE');
  });

  // 「人が判断すること」の 3: ページごとの内容を返すツールを、pages あり・なし、roles あり・なしで
  // 同じ大きな文書に当てる。応答の上限で切るツールは、omittedPages と（scope があれば）
  // scope.notReturnedPages を揃えて書く。
  const limited: Array<[string, () => string, Record<string, unknown>]> = [
    ['read_text', () => tagged, {}],
    ['inspect_annotations', () => annotated, {}],
    ['extract_structured_text', () => tagged, {}],
    ['extract_structured_text', () => tagged, { roles: ['P', 'TD'] }],
    ['extract_tables', () => tagged, {}],
  ];
  for (const [name, file, extra] of limited) {
    for (const pages of [undefined, '1-40']) {
      it(`SPEC-READER-RESPONSE-LIMIT-005 横断: ${name} ${JSON.stringify(extra)} pages=${pages ?? 'なし'}`, async () => {
        const body = await json(name, {
          filePath: file(),
          ...extra,
          ...(pages ? { pages } : {}),
        });
        expect(body.truncation.truncated).toBe(true);
        expect(typeof body.truncation.omittedPages).toBe('string');
        expect(body.truncation.hint).toContain(`pages: "${body.truncation.omittedPages}"`);
        if (body.scope !== undefined) {
          expect(body.scope.notReturnedPages).toBe(body.truncation.omittedPages);
        }
      });
    }
  }

  it('横断: search_text は応答の上限ではなく maxResults で切り、truncated と totalMatches で言う', async () => {
    const body = await json('search_text', { filePath: tagged, query: 'fox', maxResults: 5 });
    expect(body.truncated).toBe(true);
    expect(body.matches).toHaveLength(5);
    expect(body.totalMatches).toBeGreaterThan(5);
  });
});
