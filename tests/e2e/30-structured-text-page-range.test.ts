/**
 * 30 - extract_structured_text は pages を渡されたら、返す要素の文字が載るページだけを読む
 * （openspec/specs/extract-structured-text の 005・#67）
 *
 * 0.29.0 までは、pages を 1 ページにしても全ページの文字を読んでいた。S1000D Issue 4.2
 * （3,547 ページ・タグ付き）で pages: "1" が 7.8 秒・742 MiB（公開版 0.26.1）。
 *
 * 🔴 ここで固定するのは「読み方を変えても答えが変わらない」こと。全ページを読んで pages で
 * 絞った結果と、1 要素も違わない。
 */

import { readPageTree } from 'normativepdf';
import { describe, expect, it } from 'vitest';
import { openPdf } from '../../src/services/recover-service.js';
import {
  extractStructuredText,
  pagesNeededForText,
  walkStructTree,
} from '../../src/services/struct-tree-service.js';
import type { StructuredElement } from '../../src/types.js';
import { FIXTURES } from './setup.js';

/** 全ページを読んだ結果を、0.29.0 までと同じ規則で絞る。 */
function filterLikeBefore(elements: StructuredElement[], page: number, roles?: string[]) {
  return elements.filter(
    (e) => (!roles || roles.includes(e.role)) && (e.pages.length === 0 || e.pages.includes(page)),
  );
}

async function pageMap(path: string) {
  const { doc } = await openPdf(path);
  const tree = await readPageTree(doc);
  const map = new Map<number, number>();
  for (const p of tree.pages) if (p.ref) map.set(p.ref.objectNumber, p.index + 1);
  return { doc, map, count: tree.pages.length };
}

const TAGGED = Object.entries(FIXTURES).filter(([name]) =>
  ['structured', 'spanningTable', 'elementBbox', 'nestedLists', 'nestedListAcrossPages'].some(
    (n) => name === n,
  ),
);

describe('30 - extract_structured_text reads only the pages it returns', () => {
  it('検体が揃っている（タグ付きで複数ページのものを含む）', async () => {
    expect(TAGGED.length).toBeGreaterThan(0);
    const { count } = await pageMap(FIXTURES.structured);
    expect(count).toBeGreaterThan(1);
  });

  for (const [name, path] of TAGGED) {
    for (const includeBbox of [false, true]) {
      for (const roles of [undefined, ['P']]) {
        it(`SPEC-READER-EXTRACT-STRUCTURED-TEXT-005: pages を渡した結果は、全ページを読んで pages で絞った結果と同じ（${name}・bbox ${includeBbox}・roles ${roles ?? 'all'}）`, async () => {
          const whole = await extractStructuredText(path, { includeBbox, roles });
          expect(whole.isTagged).toBe(true);
          const { count } = await pageMap(path);
          for (let page = 1; page <= count; page++) {
            const ranged = await extractStructuredText(path, {
              pages: String(page),
              includeBbox,
              roles,
            });
            expect(ranged.elements, `page ${page}`).toEqual(
              filterLikeBefore(whole.elements ?? [], page, roles),
            );
          }
        });
      }
    }
  }

  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-005: ページをまたぐ要素は、範囲の外のページの文字も読む', async () => {
    const { doc, map } = await pageMap(FIXTURES.structured);
    const roots = (await walkStructTree(doc, false)) ?? [];
    // 2 ページ目だけを頼んでも、1 ページ目から続く段落を丸ごと返すので 1 ページ目も読む
    expect(pagesNeededForText(roots, map, { pages: [2], includeBbox: false })).toEqual([1, 2]);
  });

  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-005: 文字を持たない入れ物の要素のページは読まない', async () => {
    const { doc, map } = await pageMap(FIXTURES.structured);
    const roots = (await walkStructTree(doc, false)) ?? [];
    // H1 だけを頼めば、H1 のあるページだけを読む（Document などの入れ物は文字を持たない）
    const needed = pagesNeededForText(roots, map, {
      pages: [1],
      roles: ['H1'],
      includeBbox: false,
    });
    expect(needed).toEqual([1]);
    // 入れ物の矩形は子孫の文字から測るので、include_bbox では入れ物のページも読む
    const withBoxes = pagesNeededForText(roots, map, { pages: [1], includeBbox: true });
    expect(withBoxes.length).toBeGreaterThanOrEqual(needed.length);
  });
});
