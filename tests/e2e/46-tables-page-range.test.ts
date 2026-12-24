/**
 * 46 - extract_tables は pages を渡されたら、返す表の文字が載るページだけを読む
 * （openspec/specs/extract-tables の 003・#77）
 *
 * 0.47.1 までは、pages を 1 ページにしても全ページの文字を読んでいた。S1000D Issue 4.2
 * （構造要素 202,559 個）で pages: "1500" が 11.9 秒、そのうち構造木の歩きは 1.6 秒だった。
 *
 * 🔴 ここで固定するのは 2 つ。「読み方を変えても答えが変わらない」ことと、「実際に読む
 * ページが減っている」こと。後者は `buildDocumentIdToTextMap` に渡るページを見て確かめる ——
 * 答えの比較だけでは、全ページを読む実装に戻しても落ちない。
 */

import { readPageTree } from 'normativepdf';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/pdfjs-service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/pdfjs-service.js')>();
  return { ...actual, buildDocumentIdToTextMap: vi.fn(actual.buildDocumentIdToTextMap) };
});

import { buildDocumentIdToTextMap } from '../../src/services/pdfjs-service.js';
import { openPdf } from '../../src/services/recover-service.js';
import {
  extractTables,
  pagesNeededForTables,
  walkStructTree,
} from '../../src/services/struct-tree-service.js';
import type { StructElement } from '../../src/services/struct-tree-walker.js';
import { FIXTURES } from './setup.js';

const readSpy = vi.mocked(buildDocumentIdToTextMap);

/** 直前の `extractTables` が文字を読んだページ。`undefined` は全ページ。 */
function pagesRead(): number[] | undefined {
  expect(readSpy).toHaveBeenCalledTimes(1);
  return readSpy.mock.calls[0]?.[1];
}

async function tablesOf(path: string) {
  const { doc } = await openPdf(path);
  const tree = await readPageTree(doc);
  const map = new Map<number, number>();
  for (const p of tree.pages) if (p.ref) map.set(p.ref.objectNumber, p.index + 1);
  const tables: StructElement[] = [];
  const collect = (elements: readonly StructElement[]) => {
    for (const e of elements) {
      if (e.role === 'Table') tables.push(e);
      else collect(e.children);
    }
  };
  collect((await walkStructTree(doc, false)) ?? []);
  return { tables, map, count: tree.pages.length };
}

/** 表を持つタグ付きの検体: ページをまたぐ表と、1 ページに収まる表。 */
const WITH_TABLES = [
  ['spanningTable', FIXTURES.spanningTable],
  ['structured', FIXTURES.structured],
] as const;

describe('46 - extract_tables reads only the pages its tables are on', () => {
  afterEach(() => readSpy.mockClear());

  it('検体が揃っている（ページをまたぐ表と、1 ページ目だけにある表）', async () => {
    const spanning = await extractTables(FIXTURES.spanningTable);
    expect(spanning.tables?.map((t) => t.pages)).toEqual([[1, 2]]);
    const single = await extractTables(FIXTURES.structured);
    expect(single.tables?.map((t) => t.pages)).toEqual([[1]]);
    expect(single.pagesScanned).toBe(2);
  });

  for (const [name, path] of WITH_TABLES) {
    it(`SPEC-READER-EXTRACT-TABLES-003: pages を渡した結果は、全ページを読んで pages で絞った結果と同じ（${name}）`, async () => {
      const whole = await extractTables(path);
      expect(pagesRead(), 'pages を渡さないときは全ページを読む').toBeUndefined();
      const count = whole.pagesScanned;
      const specs = [
        ...Array.from({ length: count }, (_, i) => ({ spec: String(i + 1), pages: [i + 1] })),
        { spec: `1-${count}`, pages: Array.from({ length: count }, (_, i) => i + 1) },
      ];
      for (const { spec, pages } of specs) {
        readSpy.mockClear();
        const ranged = await extractTables(path, spec);
        const kept = (whole.tables ?? []).filter(
          (t) => t.pages.length === 0 || t.pages.some((p) => pages.includes(p)),
        );
        expect(ranged, `pages ${spec}`).toEqual({
          ...whole,
          tables: kept,
          totalTables: kept.length,
          pagesScanned: pages.length,
        });
      }
    });
  }

  it('SPEC-READER-EXTRACT-TABLES-003: ページをまたぐ表は、範囲の外のページの文字も読む', async () => {
    const whole = await extractTables(FIXTURES.spanningTable);
    readSpy.mockClear();
    const ranged = await extractTables(FIXTURES.spanningTable, '2');
    expect(pagesRead()).toEqual([1, 2]);
    // 1 ページ目にある行の文字も、欠けずに返る
    expect(ranged.tables).toEqual(whole.tables);
    const texts = [
      ...(ranged.tables?.[0]?.headerRows ?? []),
      ...(ranged.tables?.[0]?.bodyRows ?? []),
    ].flatMap((row) => row.cells.map((cell) => cell.text));
    expect(texts).toEqual(['Item', 'Amount', 'Sales', '100', 'Costs', '60']);
  });

  it('SPEC-READER-EXTRACT-TABLES-003: 範囲に表が無いときは、どのページの文字も読まない', async () => {
    // structured.pdf の表は 1 ページ目だけにある
    const ranged = await extractTables(FIXTURES.structured, '2');
    expect(pagesRead()).toEqual([]);
    expect(ranged.tables).toEqual([]);
    expect(ranged.totalTables).toBe(0);
  });

  it('SPEC-READER-EXTRACT-TABLES-003: ページの数が食い違う文書では全ページを読む', async () => {
    const { tables, map, count } = await tablesOf(FIXTURES.spanningTable);
    expect(tables.length).toBe(1);
    const ranged = { ranged: true, pageCount: count, numPages: count };
    expect(pagesNeededForTables(tables, map, ranged)).toEqual([1, 2]);
    // 文字の抽出の側のページの数が違う
    expect(pagesNeededForTables(tables, map, { ...ranged, numPages: count + 1 })).toBeUndefined();
    // ページ木を歩き切れなかった
    expect(pagesNeededForTables(tables, map, { ...ranged, pageCount: null })).toBeUndefined();
    // pages を渡されなかった
    expect(pagesNeededForTables(tables, map, { ...ranged, ranged: false })).toBeUndefined();
  });
});
