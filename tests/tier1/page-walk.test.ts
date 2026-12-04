/**
 * ページを 1 ページずつ順に処理して解放する（#58）
 *
 * 0.23.0 までは全ページを同時に開いて解放せず、3,700 ページの文書の summarize が
 * 3.7 GiB で強制終了された。ここでは「同時に開くのは 1 ページ」「終わったら解放する」を、
 * 数えられる偽の文書で確かめる。実物の文書での出力の一致は e2e が見る。
 */

import { describe, expect, it } from 'vitest';
import { countImagesFromDoc } from '../../src/services/pdfjs-service.js';
import { mapPagesInOrder } from '../../src/utils/page-walk.js';

/** 開いているページの数と、解放した順を数える偽の文書 */
function countingDoc(numPages: number) {
  const log = { open: 0, maxOpen: 0, opened: [] as number[], released: [] as number[] };
  const doc = {
    numPages,
    async getPage(n: number) {
      log.open++;
      log.maxOpen = Math.max(log.maxOpen, log.open);
      log.opened.push(n);
      return {
        n,
        cleanup() {
          log.open--;
          log.released.push(n);
        },
        async getOperatorList() {
          // 開いている間に、ほかのページが開く機会を与える
          await new Promise((r) => setTimeout(r, 1));
          return { fnArray: [] as number[], argsArray: [] as unknown[] };
        },
      };
    },
  };
  return { doc, log };
}

describe('mapPagesInOrder', () => {
  it('同時に開くページは 1 つだけで、結果は渡した順に並ぶ', async () => {
    const { doc, log } = countingDoc(5);
    const result = await mapPagesInOrder(doc, [3, 1, 5], async (page, n) => {
      await new Promise((r) => setTimeout(r, 1));
      return `${page.n}:${n}`;
    });
    expect(result).toEqual(['3:3', '1:1', '5:5']);
    expect(log.maxOpen).toBe(1);
    expect(log.opened).toEqual([3, 1, 5]);
  });

  it('終わったページを、次のページを開く前に解放する', async () => {
    const { doc, log } = countingDoc(3);
    const openWhenVisited: number[] = [];
    await mapPagesInOrder(doc, [1, 2, 3], async () => {
      openWhenVisited.push(log.open);
    });
    expect(openWhenVisited).toEqual([1, 1, 1]);
    expect(log.released).toEqual([1, 2, 3]);
    expect(log.open).toBe(0);
  });

  it('処理が投げたページも解放し、後ろのページは開かない', async () => {
    const { doc, log } = countingDoc(3);
    await expect(
      mapPagesInOrder(doc, [1, 2, 3], async (_page, n) => {
        if (n === 2) throw new Error('page 2 is broken');
        return n;
      }),
    ).rejects.toThrow('page 2 is broken');
    expect(log.released).toEqual([1, 2]);
    expect(log.opened).toEqual([1, 2]);
    expect(log.open).toBe(0);
  });
});

describe('全ページを回る処理（#58）', () => {
  it('countImagesFromDoc は 200 ページの文書でも、同時に 1 ページしか開かない', async () => {
    const { doc, log } = countingDoc(200);
    const count = await countImagesFromDoc(doc as never);
    expect(count).toBe(0);
    expect(log.opened).toHaveLength(200);
    expect(log.maxOpen).toBe(1);
    expect(log.open).toBe(0);
  });
});
