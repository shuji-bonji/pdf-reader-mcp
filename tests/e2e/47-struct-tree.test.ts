/**
 * 47 - 構造木は normativepdf の readStructTree で読み、ファイルごとに取り置く
 * （openspec/specs/struct-tree の 001〜004・#77 の段 2）
 *
 * 0.47.1 までは、reader が自前の走査で構造木を読み、呼び出しのたびに文書全体まで歩いていた。
 * S1000D Issue 4.2（構造要素 202,559 個）で `inspect_tags` が 2.3 秒、2 度目も同じ。
 *
 * 🔴 取り置きで固定するのは「呼ぶ順と回数で応答が変わらない」こと。構造木を読んだ回数は、
 * normativepdf の `readStructTree` が呼ばれた回数で数える。
 */
import { mkdtempSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('normativepdf', async (importOriginal) => {
  const actual = await importOriginal<typeof import('normativepdf')>();
  return { ...actual, readStructTree: vi.fn(actual.readStructTree) };
});

import { readStructTree } from 'normativepdf';
import { extractTextWithScope } from '../../src/services/pdfjs-service.js';
import { STRUCT_CACHE_ENV, structTreeCache } from '../../src/services/struct-tree-cache.js';
import {
  analyzeTags,
  extractStructuredText,
  extractTables,
} from '../../src/services/struct-tree-service.js';
import { FIXTURES } from './setup.js';
import {
  DEEP_NESTING,
  DEEP_NESTING_ELEMENTS,
  headingDocument,
  KIDS_BACK_TO_ANCESTOR,
  NO_STRUCTURE_TYPE,
  PG_ON_ANCESTOR,
  SHARED_ELEMENT,
} from './struct-tree-specimens.js';

const reads = vi.mocked(readStructTree);

const dir = mkdtempSync(join(tmpdir(), 'struct-tree-'));
const write = (name: string, bytes: Uint8Array): string => {
  const path = join(dir, `${name}.pdf`);
  writeFileSync(path, bytes);
  return path;
};

const pgOnAncestor = write('pg-on-ancestor', PG_ON_ANCESTOR);
const noStructureType = write('no-structure-type', NO_STRUCTURE_TYPE);
const deepNesting = write('deep-nesting', DEEP_NESTING);
const sharedElement = write('shared-element', SHARED_ELEMENT);
const kidsBack = write('kids-back-to-ancestor', KIDS_BACK_TO_ANCESTOR);

beforeEach(() => {
  structTreeCache.clear();
  reads.mockClear();
  delete process.env[STRUCT_CACHE_ENV];
});
afterEach(() => {
  delete process.env[STRUCT_CACHE_ENV];
});

describe('47 - the structure tree is read through readStructTree', () => {
  it('SPEC-READER-STRUCT-TREE-001: 祖先の Pg のページに当てる', async () => {
    const result = await extractStructuredText(pgOnAncestor);
    const p = result.elements?.find((e) => e.role === 'P');
    expect(p?.pages).toEqual([1]);
    expect(p?.text).toBe('Inherited page');
  });

  it('SPEC-READER-STRUCT-TREE-001: S の無い辞書とその下は読まない', async () => {
    const tags = await analyzeTags(noStructureType);
    expect(tags.totalElements).toBe(1);
    expect(tags.roleCounts).toEqual({ Document: 1 });
  });

  it('SPEC-READER-STRUCT-TREE-001: 深さ 200 より下は読まない', async () => {
    expect(DEEP_NESTING_ELEMENTS).toBe(301);
    const tags = await analyzeTags(deepNesting);
    // 根の子が深さ 0。深さ 0〜200 の 201 個（すべて Div）を数え、その下の Div と P は数えない
    expect(tags.totalElements).toBe(201);
    expect(tags.roleCounts).toEqual({ Div: 201 });
  });

  it('SPEC-READER-STRUCT-TREE-002: 2 つの親が同じ要素を持つ', async () => {
    const tags = await analyzeTags(sharedElement);
    expect(tags.roleCounts).toEqual({ Sect: 2, P: 1 });
    const result = await extractStructuredText(sharedElement);
    const paragraphs = result.elements?.filter((e) => e.role === 'P') ?? [];
    expect(paragraphs.map((e) => e.text)).toEqual(['Shared paragraph']);
  });

  it('SPEC-READER-STRUCT-TREE-002: K が祖先に戻る', async () => {
    const tags = await analyzeTags(kidsBack);
    expect(tags.roleCounts).toEqual({ Sect: 1, P: 1 });
  });
});

describe('47 - the structure tree is kept per file', () => {
  it('SPEC-READER-STRUCT-TREE-003: 2 度目は構造木を読み直さない', async () => {
    await analyzeTags(FIXTURES.structured);
    await extractStructuredText(FIXTURES.structured, { pages: '1' });
    await extractTables(FIXTURES.structured);
    await extractTextWithScope(FIXTURES.structured);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it('SPEC-READER-STRUCT-TREE-003: 呼ぶ順と回数で応答が変わらない', async () => {
    const paths = [
      FIXTURES.structured,
      FIXTURES.spanningTable,
      FIXTURES.nestedLists,
      FIXTURES.elementBbox,
      sharedElement,
    ];
    const calls: [string, (path: string) => Promise<unknown>][] = [
      ['inspect_tags', (path) => analyzeTags(path)],
      ['extract_structured_text', (path) => extractStructuredText(path, { includeBbox: true })],
      ['extract_structured_text 1', (path) => extractStructuredText(path, { pages: '1' })],
      ['extract_tables', (path) => extractTables(path)],
      ['read_text', (path) => extractTextWithScope(path)],
    ];

    // 取り置きを止めて 1 度ずつ
    process.env[STRUCT_CACHE_ENV] = 'off';
    const expected = new Map<string, unknown>();
    for (const path of paths) {
      for (const [name, call] of calls) expected.set(`${path} ${name}`, await call(path));
    }
    delete process.env[STRUCT_CACHE_ENV];

    reads.mockClear();
    for (const order of [calls, [...calls].reverse(), calls]) {
      for (const path of paths) {
        for (const [name, call] of order) {
          expect(await call(path), `${path} ${name}`).toEqual(expected.get(`${path} ${name}`));
        }
      }
    }
    // 取り置きは 2 ファイルまでなので読み直しはあるが、呼んだ回数（75）よりずっと少ない
    expect(reads.mock.calls.length).toBeLessThanOrEqual(paths.length * 3);
  });

  it('SPEC-READER-STRUCT-TREE-003: 書き換えられたファイルは読み直す', async () => {
    const path = write('rewritten', headingDocument('First title'));
    const before = await extractStructuredText(path);
    expect(before.elements?.map((e) => e.text)).toEqual(['First title']);

    // 大きさが同じで、更新時刻だけが違う書き換え
    const { size, mtime } = statSync(path);
    writeFileSync(path, headingDocument('Other title'));
    utimesSync(path, mtime, new Date(mtime.getTime() + 5000));
    expect(statSync(path).size).toBe(size);

    const after = await extractStructuredText(path);
    expect(after.elements?.map((e) => e.text)).toEqual(['Other title']);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('SPEC-READER-STRUCT-TREE-004: 3 つ目のファイルを読むと、いちばん古いファイルの分を捨てる', async () => {
    const [a, b, c] = [FIXTURES.structured, FIXTURES.spanningTable, FIXTURES.nestedLists];
    await analyzeTags(a);
    await analyzeTags(b);
    await analyzeTags(b);
    expect(reads).toHaveBeenCalledTimes(2);
    await analyzeTags(c);
    expect(structTreeCache.stats().files).toHaveLength(2);
    await analyzeTags(a);
    expect(reads).toHaveBeenCalledTimes(4);
  });

  it('SPEC-READER-STRUCT-TREE-004: 環境変数で止める', async () => {
    process.env[STRUCT_CACHE_ENV] = 'off';
    await analyzeTags(FIXTURES.structured);
    await analyzeTags(FIXTURES.structured);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(structTreeCache.stats().files).toEqual([]);
  });
});
