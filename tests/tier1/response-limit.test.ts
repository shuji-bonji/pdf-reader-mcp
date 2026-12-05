/**
 * 応答の長さの上限を、JSON を壊さずに守る（openspec/specs/response-limit・#69）
 */
import { describe, expect, it } from 'vitest';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  pagesHint,
  toPageRange,
  truncateMarkdown,
} from '../../src/utils/response-limit.js';

const LIMIT = 2_000;

describe('toPageRange', () => {
  it('pages の引数の形にする', () => {
    expect(toPageRange([5, 1, 2, 3, 9, 9])).toBe('1-3,5,9');
    expect(toPageRange([])).toBe('');
  });
});

describe('formatJsonWithinLimit', () => {
  it('SPEC-READER-RESPONSE-LIMIT-001: 上限に収まる応答は切らず truncation を書かない', () => {
    const value = { scope: { a: 1 }, pages: [{ page: 1, text: 'hello' }] };
    const out = formatJsonWithinLimit(value, { hint: pagesHint('read_text'), limit: LIMIT });
    expect(out).toBe(JSON.stringify(value, null, 2));
    expect(JSON.parse(out).truncation).toBeUndefined();
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 値だけの配列を 1 行に書けば収まる応答は切らない', () => {
    const value = {
      elements: [{ role: 'Document', pages: Array.from({ length: 300 }, (_, i) => i + 1) }],
    };
    expect(JSON.stringify(value, null, 2).length).toBeGreaterThan(LIMIT);
    const out = formatJsonWithinLimit(value, {
      hint: pagesHint('extract_structured_text'),
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    expect(JSON.parse(out)).toEqual(value);
    expect(out).toContain('"pages": [1, 2, 3,');
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 上限を超える JSON は要素の境目で切り、JSON として読める', () => {
    const pages = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: 'x'.repeat(100) }));
    const out = formatJsonWithinLimit(
      { scope: { textExtraction: { status: 'read' } }, pages },
      { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
    );
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(Object.keys(body)[0]).toBe('truncation');
    expect(body.truncation.truncated).toBe(true);
    expect(body.truncation.path).toBe('pages');
    expect(body.truncation.total).toBe(40);
    expect(body.truncation.returned).toBe(body.pages.length);
    expect(body.pages.length).toBeGreaterThan(0);
    expect(body.pages.length).toBeLessThan(40);
    // 返した要素は丸ごと（中身を削っていない）
    for (const p of body.pages) expect(p.text).toHaveLength(100);
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 読んだが返していないページを omittedPages と射程に書き、案内に同じ範囲を書く', () => {
    const pages = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: 'x'.repeat(100) }));
    const body = JSON.parse(
      formatJsonWithinLimit(
        { scope: { textExtraction: { status: 'read' } }, pages },
        { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    const n = body.pages.length;
    expect(body.truncation.omittedPages).toBe(`${n + 1}-40`);
    expect(body.scope.notReturnedPages).toBe(`${n + 1}-40`);
    expect(body.scope.textExtraction).toEqual({ status: 'read' });
    expect(body.truncation.hint).toContain(`pages: "${n + 1}-40"`);
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 返した要素にも含まれるページは omittedPages に入れない', () => {
    const elements = [
      { role: 'P', text: 'a'.repeat(600), pages: [1, 2] },
      { role: 'P', text: 'b'.repeat(600), pages: [2, 3] },
      { role: 'P', text: 'c'.repeat(600), pages: [3, 4] },
      { role: 'P', text: 'd'.repeat(600), pages: [4] },
    ];
    const body = JSON.parse(
      formatJsonWithinLimit(
        { elements },
        { hint: pagesHint('extract_structured_text'), pageKeyed: true, limit: LIMIT },
      ),
    );
    expect(body.elements).toHaveLength(2);
    expect(body.truncation.omittedPages).toBe('4');
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: ページを読んだことを言わない要素では omittedPages を書かない', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ title: `Item ${i}`, page: i + 1 }));
    const body = JSON.parse(
      formatJsonWithinLimit(
        { outlines: { count: 60, items } },
        { hint: noNarrowingHint('inspect_catalog'), limit: LIMIT },
      ),
    );
    expect(body.truncation.path).toBe('outlines.items');
    expect(body.truncation.omittedPages).toBeUndefined();
    expect(body.outlines.count).toBe(60);
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 要素 1 つでも収まらないときは、その 1 つを残し文字列を短くした長さを書く', () => {
    const text = 'y'.repeat(10_000);
    const out = formatJsonWithinLimit(
      {
        scope: {},
        pages: [
          { page: 1, text },
          { page: 2, text },
        ],
      },
      { hint: pagesHint('read_text'), pageKeyed: true, limit: LIMIT },
    );
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.pages).toHaveLength(1);
    expect(body.truncation.returned).toBe(1);
    expect(body.truncation.omittedPages).toBe('2');
    expect(body.truncation.cutStrings).toEqual([
      { path: 'pages[0].text', returnedChars: body.pages[0].text.length, totalChars: 10_000 },
    ]);
    expect(body.pages[0].text.length).toBeGreaterThan(0);
  });

  it('SPEC-READER-RESPONSE-LIMIT-001: 入れ子の木は、外側を 1 要素まで減らしたうえで内側の配列を切る', () => {
    const leaf = (i: number) => ({ type: 'P', id: i, children: [] as unknown[] });
    const tree = {
      root: [
        { type: 'Document', children: Array.from({ length: 200 }, (_, i) => leaf(i)) },
        { type: 'Document', children: Array.from({ length: 200 }, (_, i) => leaf(i)) },
      ],
    };
    const out = formatJsonWithinLimit(tree, {
      hint: noNarrowingHint('inspect_tags'),
      limit: LIMIT,
    });
    expect(out.length).toBeLessThanOrEqual(LIMIT);
    const body = JSON.parse(out);
    expect(body.truncation.path).toBe('root');
    expect(body.truncation.returned).toBe(1);
    expect(body.truncation.total).toBe(2);
    expect(body.truncation.nestedCuts[0].path).toBe('root[0].children');
    expect(body.truncation.nestedCuts[0].total).toBe(200);
    expect(body.root[0].children.length).toBe(body.truncation.nestedCuts[0].returned);
  });

  it('SPEC-READER-RESPONSE-LIMIT-002: 出力を絞る引数を持たないツールは、取る手が無いことを案内に書く', () => {
    const body = JSON.parse(
      formatJsonWithinLimit(
        { fonts: Array.from({ length: 100 }, (_, i) => ({ name: `F${i}`, pad: 'z'.repeat(40) })) },
        { hint: noNarrowingHint('inspect_fonts'), limit: LIMIT },
      ),
    );
    expect(body.truncation.hint).toContain('no argument');
    expect(body.truncation.hint).not.toContain('pages');
  });
});

describe('truncateMarkdown', () => {
  it('SPEC-READER-RESPONSE-LIMIT-002: Markdown は上限で切り、そのツールで取れる手を注記に書く', () => {
    const { text, truncated } = truncateMarkdown(
      'x'.repeat(LIMIT + 10),
      'Pass a smaller max_outline_items.',
      LIMIT,
    );
    expect(truncated).toBe(true);
    expect(text.startsWith('x'.repeat(LIMIT))).toBe(true);
    expect(text).toContain('Pass a smaller max_outline_items.');
    expect(text).not.toContain('Use page range parameters');
  });

  it('上限に収まる Markdown はそのまま', () => {
    expect(truncateMarkdown('hello', 'x', LIMIT)).toEqual({ text: 'hello', truncated: false });
  });
});
