/**
 * 構造木の取り置きの上限（openspec/specs/struct-tree の 004）。
 * 上限を小さくした取り置きで、捨てる順と、取り置かない条件を確かめる。
 */
import { describe, expect, it } from 'vitest';
import {
  type FileIdentity,
  StructTreeCache,
  structCacheEnabled,
} from '../../src/services/struct-tree-cache.js';
import type { StructElement } from '../../src/services/struct-tree-walker.js';

const element = (children: StructElement[] = []): StructElement => ({
  role: 'P',
  actualText: null,
  alt: null,
  lang: null,
  contentRefs: [{ pageObjNum: 5, mcid: 0 }],
  children,
  layoutBBox: null,
});
/** 要素が `n` 個の木（根 1 つと、その子 n - 1 個）。 */
const tree = (n: number): StructElement[] => [
  element(Array.from({ length: n - 1 }, () => element())),
];
const file = (name: string, mtimeMs = 1): FileIdentity => ({
  realPath: `/tmp/${name}.pdf`,
  size: 100,
  mtimeMs,
});

describe('StructTreeCache', () => {
  it('SPEC-READER-STRUCT-TREE-004: 最後に使った 2 ファイルまで取り置く', () => {
    const cache = new StructTreeCache(2, 100);
    cache.set(file('a'), false, tree(3));
    cache.set(file('b'), false, tree(3));
    expect(cache.get(file('a'), false)).toBeDefined(); // a が最近に使った方になる
    cache.set(file('c'), false, tree(3));
    expect(cache.stats().files).toEqual(['/tmp/c.pdf', '/tmp/a.pdf']);
    expect(cache.get(file('b'), false)).toBeUndefined();
  });

  it('SPEC-READER-STRUCT-TREE-004: 要素の合計が上限を超えるときは、古い方から捨てる', () => {
    const cache = new StructTreeCache(2, 10);
    cache.set(file('a'), false, tree(6));
    cache.set(file('b'), false, tree(6));
    expect(cache.stats()).toEqual({ files: ['/tmp/b.pdf'], elements: 6 });
  });

  it('SPEC-READER-STRUCT-TREE-004: 1 ファイルで上限を超える木は取り置かない', () => {
    const cache = new StructTreeCache(2, 10);
    cache.set(file('a'), false, tree(4));
    cache.set(file('big'), false, tree(11));
    expect(cache.get(file('big'), false)).toBeUndefined();
    expect(cache.stats()).toEqual({ files: ['/tmp/a.pdf'], elements: 4 });
  });

  it('SPEC-READER-STRUCT-TREE-003: 大きさか更新時刻が違えば、取り置きは使わない', () => {
    const cache = new StructTreeCache();
    cache.set(file('a', 1), false, tree(2));
    expect(cache.get(file('a', 2), false)).toBeUndefined();
    expect(cache.get({ ...file('a', 1), size: 101 }, false)).toBeUndefined();
    expect(cache.get(file('a', 1), false)?.roots).toHaveLength(1);
    // 書き換えた後の木を取り置くと、同じパスの古い分は捨てる
    cache.set(file('a', 2), false, tree(2));
    expect(cache.stats().files).toEqual(['/tmp/a.pdf']);
    expect(cache.get(file('a', 1), false)).toBeUndefined();
  });

  it('SPEC-READER-STRUCT-TREE-003: 取り置いた木は書き換えられない', () => {
    const cache = new StructTreeCache();
    cache.set(file('a'), false, tree(2));
    const roots = cache.get(file('a'), false)?.roots as StructElement[];
    expect(() => roots.push(element())).toThrow(TypeError);
    expect(() => roots[0]?.children.push(element())).toThrow(TypeError);
    expect(() => {
      (roots[0] as StructElement).role = 'H1';
    }).toThrow(TypeError);
    expect(() => roots[0]?.contentRefs.push({ pageObjNum: 1, mcid: 1 })).toThrow(TypeError);
  });

  it('構造木の無い文書（null）も取り置く', () => {
    const cache = new StructTreeCache();
    cache.set(file('untagged'), false, null);
    expect(cache.get(file('untagged'), false)).toEqual({ roots: null });
  });

  it('SPEC-READER-STRUCT-TREE-004: PDF_READER_STRUCT_CACHE が off のときだけ止まる', () => {
    expect(structCacheEnabled({})).toBe(true);
    expect(structCacheEnabled({ PDF_READER_STRUCT_CACHE: 'off' })).toBe(false);
    expect(structCacheEnabled({ PDF_READER_STRUCT_CACHE: ' OFF ' })).toBe(false);
    expect(structCacheEnabled({ PDF_READER_STRUCT_CACHE: 'on' })).toBe(true);
  });
});
