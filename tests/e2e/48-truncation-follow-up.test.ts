/**
 * 48 - 切った応答の案内どおりに呼び直して、要素を取りこぼさない
 *
 * openspec/specs/response-limit の 005・006〜009（変更 truncation-follow-up-pages）。
 * 0.48.x までは次のとおりだった（2026-12-25 の試用）。
 *
 * - `extract_tables`・`extract_structured_text`: 返した要素と切った要素が同じページにあると、
 *   そのページが `omittedPages` に入らず、案内どおりに呼び直すと残りの要素がどの応答にも現れない
 * - `extract_structured_text`: ページごとの `extractability` が上限の大半を使い、`pages` なしでは
 *   根の要素 1 個しか返らない。`roles` で要素が全部返っても、51 ページ以降を返していないと書く
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARACTER_LIMIT } from '../../src/constants.js';
import { registerAllTools } from '../../src/tools/index.js';
import { taggedPdf } from './consistent-truncation-specimens.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

let client: Client;
let tables = '';
let big = '';
let onePage = '';

async function json(name: string, args: Record<string, unknown>): Promise<Body> {
  const result = (await client.callTool({
    name,
    arguments: { ...args, responseFormat: 'json' },
  })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  expect(result.isError === true).toBe(false);
  expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
  return JSON.parse(text);
}

/** `omittedPages` を `pages` に渡して、`truncation` が無くなるまで呼び直す */
async function follow(
  name: string,
  args: Record<string, unknown>,
  collect: (body: Body) => void,
): Promise<number> {
  let pages: string | undefined = args.pages as string | undefined;
  let calls = 0;
  for (;;) {
    const body = await json(name, { ...args, ...(pages ? { pages } : {}) });
    calls++;
    collect(body);
    const next: string | undefined = body.truncation?.omittedPages;
    if (!next) return calls;
    // 同じ範囲をもう一度案内されたら、進まない
    expect(next).not.toBe(pages);
    pages = next;
    expect(calls).toBeLessThan(60);
  }
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-follow-'));
  tables = join(dir, 'tables-60.pdf');
  big = join(dir, 'big-138.pdf');
  onePage = join(dir, 'one-page-tables.pdf');
  // 17 ページ・表 60 個（前の 9 ページに 4 個ずつ、後の 8 ページに 3 個ずつ）
  writeFileSync(
    tables,
    taggedPdf({
      pages: 17,
      paragraphsPerPage: 0,
      tableRowsPerPage: 5,
      tablesPerPage: (p) => (p < 9 ? 4 : 3),
    }),
  );
  // 138 ページ・1,502 要素（Document 1 + H2 150 + P 1,351）
  writeFileSync(
    big,
    taggedPdf({
      pages: 138,
      headingsPerPage: (p) => (p < 12 ? 2 : 1),
      paragraphsPerPage: (p) => (p < 109 ? 10 : 9),
      tableRowsPerPage: 0,
    }),
  );
  // 1 ページの表だけで上限を超える
  writeFileSync(
    onePage,
    taggedPdf({ pages: 1, paragraphsPerPage: 0, tableRowsPerPage: 6, tablesPerPage: 12 }),
  );
  const server = new McpServer({ name: 'reader-follow', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'reader-follow', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('48 - truncation follow-up', () => {
  it('SPEC-READER-RESPONSE-LIMIT-009 omittedPages をたどると、表を 1 つも取りこぼさない', async () => {
    const first = await json('extract_tables', { filePath: tables });
    expect(first.totalTables).toBe(60);
    expect(first.truncation.path).toBe('tables');
    // ページの途中で切れている: 最後に返した表のページが omittedPages と partlyReturnedPages にある
    const lastPage = first.tables[first.tables.length - 1].pages[0];
    expect(first.truncation.omittedPages.startsWith(`${lastPage}-`)).toBe(true);
    expect(first.truncation.partlyReturnedPages).toBe(String(lastPage));
    expect(first.truncation.hint).toContain(`pages: "${first.truncation.omittedPages}"`);

    const got = new Set<number>();
    const calls = await follow('extract_tables', { filePath: tables }, (body) => {
      for (const t of body.tables) got.add(t.index);
    });
    expect(calls).toBeGreaterThan(1);
    expect([...got].sort((a, b) => a - b)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  });

  it('SPEC-READER-RESPONSE-LIMIT-005 ページの途中で切った extract_structured_text を omittedPages でたどる', async () => {
    const key = (e: Body) => `${e.role}|${e.text}|${e.pages.join(',')}`;
    const perPage = new Map<string, number>();
    for (let p = 1; p <= 60; p++) {
      const body = await json('extract_structured_text', { filePath: big, pages: String(p) });
      expect(body.truncation).toBeUndefined();
      for (const e of body.elements) if (e.text) perPage.set(key(e), p);
    }
    // ページの途中で切れる応答を 1 つ選ぶ（始めのページをずらすと、切れる位置が変わる）
    let first: Body;
    // （前の 12 ページは見出しが 2 つなので、始めのページで 1 ページあたりの大きさが変わる）
    let args: Record<string, unknown> = {};
    let from = 0;
    for (const start of [1, 4, 7, 10, 12, 13]) {
      from = start;
      args = { filePath: big, pages: `${start}-60` };
      first = await json('extract_structured_text', args);
      if (first.truncation.partlyReturnedPages) break;
    }
    expect(first.truncation.partlyReturnedPages).toBeDefined();
    const last = first.elements[first.elements.length - 1];
    expect(pagesIn(first.truncation.omittedPages)).toContain(last.pages[0]);
    expect(first.truncation.partlyReturnedPages).toBe(String(last.pages[0]));
    expect(first.scope.notReturnedPages).toBe(first.truncation.omittedPages);

    const got = new Set<string>();
    await follow('extract_structured_text', args, (body) => {
      for (const e of body.elements) if (e.text) got.add(key(e));
    });
    const expected = [...perPage].filter(([, p]) => p >= from).map(([k]) => k);
    expect([...got].sort()).toEqual(expected.sort());
  });

  it('SPEC-READER-RESPONSE-LIMIT-006 1 ページの要素だけで上限を超えるときは、同じ pages を渡す手を案内しない', async () => {
    const body = await json('extract_tables', { filePath: onePage, pages: '1' });
    expect(body.truncation.omittedPages).toBe('1');
    expect(body.truncation.hint).not.toContain('pages: "1"');
    expect(body.truncation.hint).toContain('Page 1 alone does not fit');
  });

  it('SPEC-READER-RESPONSE-LIMIT-007 pages なしで呼んでも、根の要素より先の要素が返る', async () => {
    const body = await json('extract_structured_text', { filePath: big });
    expect(body.truncation.path).toBe('elements');
    expect(body.truncation.total).toBe(1502);
    expect(body.truncation.returned).toBeGreaterThanOrEqual(2);
    // 返した要素のうち、子孫を持たない要素（根の Document 以外）のページ
    const leafPages = new Set<number>(
      body.elements.filter((e: Body) => e.role !== 'Document').flatMap((e: Body) => e.pages),
    );
    expect(body.extractability.length).toBeGreaterThan(0);
    for (const o of body.extractability) expect(leafPages.has(o.page)).toBe(true);
    expect(body.truncation.nestedCuts).toContainEqual({
      path: 'extractability',
      returned: body.extractability.length,
      total: 138,
    });
  });

  it('SPEC-READER-RESPONSE-LIMIT-008 roles で絞った要素は全部返り、extractability だけが切れる', async () => {
    const body = await json('extract_structured_text', { filePath: big, roles: ['H2'] });
    expect(body.elements).toHaveLength(150);
    expect(body.truncation.path).toBe('extractability');
    expect(body.truncation.omittedPages).toBeDefined();
    expect(body.scope.notReturnedPages).toBeUndefined();
    expect(body.truncation.hint).toContain('All 150 elements are returned');
    expect(body.truncation.hint).toContain(`pages: "${body.truncation.omittedPages}"`);
  });
});

/** "4-40" や "3,5-7" をページ番号の配列にする */
function pagesIn(range: string): number[] {
  return range.split(',').flatMap((part) => {
    const [a, b] = part.split('-').map(Number);
    return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
}
