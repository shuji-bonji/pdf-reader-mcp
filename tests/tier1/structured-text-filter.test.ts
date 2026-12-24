/**
 * extract_structured_text: pages・roles で返さない要素は、文字を組み立てない（#146）
 *
 * 返す要素と順はこれまでと同じで、変わるのは「返さない要素の文字を引かない」ことだけ。
 * 引いた ID を数えて確かめる。
 */
import { describe, expect, it } from 'vitest';
import { buildStructuredText, pagesNeededForText } from '../../src/services/struct-tree-service.js';
import type { ContentRef, StructElement } from '../../src/services/struct-tree-walker.js';
import { pdfjsMarkedContentId } from '../../src/services/struct-tree-walker.js';

const el = (
  role: string,
  contentRefs: ContentRef[],
  children: StructElement[] = [],
): StructElement => ({
  role,
  actualText: null,
  alt: null,
  lang: null,
  contentRefs,
  children,
  layoutBBox: null,
});

/** ページのオブジェクト番号 101〜104 が、ページ 1〜4。 */
const pageNumByObjNum = new Map([
  [101, 1],
  [102, 2],
  [103, 3],
  [104, 4],
]);
const ref = (page: number, mcid: number): ContentRef => ({ pageObjNum: 100 + page, mcid });

/** 引いた ID を覚える Map。 */
class CountingMap extends Map<string, string> {
  readonly asked: string[] = [];
  override get(key: string): string | undefined {
    this.asked.push(key);
    return super.get(key);
  }
}

function specimen(): { roots: StructElement[]; idToText: CountingMap } {
  const roots = [
    el(
      'Document',
      [],
      [
        el('H1', [ref(1, 0)]),
        el('P', [ref(1, 1)]),
        // ページ 2 から 3 に続く段落
        el('P', [ref(2, 0), ref(3, 0)]),
        el(
          'L',
          [],
          [
            el(
              'LI',
              [],
              [
                el('Lbl', [ref(3, 1)]),
                el(
                  'LBody',
                  [ref(3, 2)],
                  [
                    // 項目の本体の中の、次のページのリスト
                    el('L', [], [el('LI', [], [el('Lbl', [ref(4, 0)]), el('LBody', [ref(4, 1)])])]),
                  ],
                ),
              ],
            ),
          ],
        ),
        el('Table', [], [el('TR', [], [el('TH', [ref(4, 2)]), el('TD', [ref(4, 3)])])]),
        // 内容項目を持たない要素（ページが空）
        el('P', []),
        // ページの分からない内容項目だけを持つ要素（ページが空）
        el('P', [{ pageObjNum: 999, mcid: 0 }]),
      ],
    ),
  ];
  const idToText = new CountingMap();
  for (const page of [1, 2, 3, 4]) {
    for (let mcid = 0; mcid < 4; mcid++) {
      idToText.set(pdfjsMarkedContentId(ref(page, mcid)), `p${page}m${mcid} `);
    }
  }
  return { roots, idToText };
}

/** これまでの選び方: 全部を組み立ててから、役割とページで選ぶ。 */
function filteredAfterwards(
  roots: StructElement[],
  idToText: Map<string, string>,
  options: { roles?: string[]; pages?: number[] },
) {
  let all = buildStructuredText(roots, idToText, pageNumByObjNum);
  if (options.roles && options.roles.length > 0) {
    const wanted = new Set(options.roles);
    all = all.filter((e) => wanted.has(e.role));
  }
  if (options.pages && options.pages.length > 0) {
    const wanted = new Set(options.pages);
    all = all.filter((e) => e.pages.length === 0 || e.pages.some((p) => wanted.has(p)));
  }
  return all;
}

const FILTERS: Array<{ roles?: string[]; pages?: number[] }> = [
  {},
  { pages: [1] },
  { pages: [2] },
  { pages: [3] },
  { pages: [4] },
  { pages: [1, 4] },
  { pages: [9] },
  { roles: ['P'] },
  { roles: ['LI'] },
  { roles: ['Table', 'H1'] },
  { roles: ['P'], pages: [3] },
  { roles: ['LI', 'L'], pages: [4] },
  { roles: ['Figure'] },
  { roles: [], pages: [] },
];

describe('buildStructuredText: 返す要素を先に選ぶ（#146）', () => {
  it('返す要素と順は、全部を組み立ててから選んだときと同じ', () => {
    for (const filter of FILTERS) {
      const { roots, idToText } = specimen();
      expect(buildStructuredText(roots, idToText, pageNumByObjNum, filter)).toEqual(
        filteredAfterwards(roots, idToText, filter),
      );
    }
  });

  it('pages で返さない要素の文字は引かない', () => {
    const { roots, idToText } = specimen();
    const out = buildStructuredText(roots, idToText, pageNumByObjNum, { pages: [1] });
    expect(out.map((e) => e.role)).toEqual(['Document', 'H1', 'P', 'P', 'P']);
    // ページ 1 の H1 と P、ページの分からない内容項目を持つ P だけを引く。
    // ページ 2〜4 の段落・リスト・表は引かない
    expect(idToText.asked.sort()).toEqual(['p101R_mc0', 'p101R_mc1', 'p999R_mc0']);
  });

  it('roles で返さない要素の文字は引かない', () => {
    const { roots, idToText } = specimen();
    const out = buildStructuredText(roots, idToText, pageNumByObjNum, { roles: ['Table'] });
    expect(out).toHaveLength(1);
    expect(out[0].rows).toEqual([
      [
        { text: 'p4m2', isHeader: true },
        { text: 'p4m3', isHeader: false },
      ],
    ]);
    expect(idToText.asked.sort()).toEqual(['p104R_mc2', 'p104R_mc3']);
  });

  it('範囲に触れる要素は丸ごと返す（ページをまたぐ段落・項目の外のリスト）', () => {
    const { roots, idToText } = specimen();
    const out = buildStructuredText(roots, idToText, pageNumByObjNum, { pages: [3] });
    const spanning = out.find((e) => e.role === 'P' && e.pages.length === 2);
    expect(spanning).toMatchObject({ pages: [2, 3], text: 'p2m0 p3m0' });
    // ページ 3 の項目は返し、その本体の中のページ 4 のリストとその項目は返さない
    expect(out.filter((e) => e.role === 'LI')).toHaveLength(1);
    expect(out.find((e) => e.role === 'LI')).toMatchObject({ pages: [3], label: 'p3m1' });
    // 外側のリストは範囲に触れるので返す。ページ 4 だけの内側のリストは返さない
    expect(out.filter((e) => e.role === 'L').map((e) => e.pages)).toEqual([[3, 4]]);
  });

  it('pagesNeededForText は、返す要素の文字が載っているページを返す', () => {
    const { roots } = specimen();
    expect(pagesNeededForText(roots, pageNumByObjNum, { pages: [3], includeBbox: false })).toEqual([
      2, 3,
    ]);
    expect(
      pagesNeededForText(roots, pageNumByObjNum, {
        pages: [4],
        roles: ['Table'],
        includeBbox: false,
      }),
    ).toEqual([4]);
  });
});
