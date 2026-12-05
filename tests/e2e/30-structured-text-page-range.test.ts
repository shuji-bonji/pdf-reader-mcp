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
import { toPageRange } from '../../src/utils/response-limit.js';
import { FIXTURES } from './setup.js';

/** 全ページを読んだ結果を、0.29.0 までと同じ規則で絞る。 */
function filterLikeBefore(elements: StructuredElement[], page: number, roles?: string[]) {
  return elements.filter(
    (e) => (!roles || roles.includes(e.role)) && (e.pages.length === 0 || e.pages.includes(page)),
  );
}

/**
 * 全ページを読んだ要素の矩形を、1 ページの範囲で読んだときの形にする（006・#76）。
 * 矩形は範囲のページの分だけ、範囲の外のページは boxesOmittedPages。宣言された /BBox は
 * 最初のページの矩形なので、そのページが範囲の外なら注記ごと消える。
 */
function boxesInRange(e: StructuredElement, page: number): StructuredElement {
  const out: StructuredElement = { ...e };
  const outside = e.pages.filter((p) => p !== page);
  const declaredOutside =
    e.boxes?.[0]?.basis === 'layout-attribute-bbox' && e.boxes[0].page !== page;
  const kept = (e.boxes ?? []).filter((b) => b.page === page);
  if (kept.length > 0) out.boxes = kept;
  else delete out.boxes;
  if (declaredOutside) delete out.boxNote;
  // 範囲のページで測れず範囲の外のページがある要素には「測れなかった」と書かない
  if (kept.length === 0 && outside.length > 0 && e.boxes && e.boxes.length > 0) delete out.boxNote;
  if (outside.length > 0) out.boxesOmittedPages = toPageRange(outside);
  return out;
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
            const expected = filterLikeBefore(whole.elements ?? [], page, roles);
            expect(ranged.elements, `page ${page}`).toEqual(
              includeBbox ? expected.map((e) => boxesInRange(e, page)) : expected,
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
  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-005: include_bbox のときも、入れ物の範囲の外のページは読まない', async () => {
    for (const [name, path] of TAGGED) {
      const { doc, map, count } = await pageMap(path);
      const roots = (await walkStructTree(doc, false)) ?? [];
      for (let page = 1; page <= count; page++) {
        const text = pagesNeededForText(roots, map, { pages: [page], includeBbox: false });
        const boxes = pagesNeededForText(roots, map, { pages: [page], includeBbox: true });
        const expected = [...new Set([...text, page])].sort((a, b) => a - b);
        expect(boxes, `${name} page ${page}`).toEqual(expected);
      }
    }
  });

  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-006: 範囲の外のページの矩形は返さず、そのページを boxesOmittedPages に書く', async () => {
    const whole = await extractStructuredText(FIXTURES.structured, { includeBbox: true });
    const spanning = (whole.elements ?? []).find(
      (e) => e.text !== null && e.pages.length === 2 && e.pages[0] === 1,
    );
    expect(spanning, '1〜2 ページにまたがる文字を持つ要素').toBeDefined();
    const ranged = await extractStructuredText(FIXTURES.structured, {
      pages: '1',
      includeBbox: true,
    });
    const same = (ranged.elements ?? []).find(
      (e) => e.role === spanning?.role && e.text === spanning?.text,
    );
    expect(same?.boxes).toEqual(spanning?.boxes?.filter((b) => b.page === 1));
    expect(same?.boxes?.length).toBeGreaterThan(0);
    expect(same?.boxesOmittedPages).toBe('2');
  });

  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-006: pages を渡さないときは boxesOmittedPages を書かない', async () => {
    const whole = await extractStructuredText(FIXTURES.structured, { includeBbox: true });
    expect((whole.elements ?? []).some((e) => e.boxesOmittedPages !== undefined)).toBe(false);
  });
});
