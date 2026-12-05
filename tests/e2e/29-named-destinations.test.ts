/**
 * 29 - しおりの名前付きの行き先をページ番号に解決する（openspec/specs/inspect-catalog・#68）
 *
 * 0.29.0 までは、名前付きの行き先（ISO 32000-2 §12.3.2.4）を持つしおりの page が常に null だった。
 * S1000D Issue 4.2 / 7 では、返した 40 項目のどれにも page が無かった。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { inspectCatalog } from '../../src/services/catalog-service.js';
import type { ActionInfo, CatalogInventory, OutlinesInfo } from '../../src/types.js';
import { formatCatalogMarkdown } from '../../src/utils/formatter.js';
import {
  createNamedDestinationSpecimens,
  type NamedDestinationSpecimens,
} from './named-destinations-specimens.js';

let specimens: NamedDestinationSpecimens;
let inv: CatalogInventory;

function outlinesOf(c: CatalogInventory): OutlinesInfo {
  if ('status' in c.outlines) throw new Error(`outlines: ${JSON.stringify(c.outlines)}`);
  return c.outlines;
}

beforeAll(async () => {
  specimens = await createNamedDestinationSpecimens();
  inv = await inspectCatalog(specimens.named, { maxOutlineItems: 50 });
});

describe('29 - named destinations', () => {
  it('SPEC-READER-INSPECT-CATALOG-001: 名前木の文字列の名前をページ番号に解決する', () => {
    const item = outlinesOf(inv).items[0];
    expect(item).toMatchObject({ title: 'Chapter 1', page: 2, named: 'chap1' });
    expect(item.namedResolution).toEqual({ status: 'resolved', via: 'name-tree' });
  });

  it('SPEC-READER-INSPECT-CATALOG-001: 目録の /Dests の名前を、/D を持つ辞書の値からページ番号に解決する', () => {
    const item = outlinesOf(inv).items[1];
    expect(item).toMatchObject({ title: 'Chapter 2', page: 3, named: 'Chap2' });
    expect(item.namedResolution).toEqual({ status: 'resolved', via: 'catalog-dests' });
  });

  it('SPEC-READER-INSPECT-CATALOG-001: エスケープを展開したバイト列で名前木のキーと比べる', () => {
    const item = outlinesOf(inv).items[4];
    expect(item).toMatchObject({ title: 'Chapter 5', page: 5, named: 'Chap5' });
    expect(item.namedResolution?.status).toBe('resolved');
  });

  it('SPEC-READER-INSPECT-CATALOG-001: GoTo アクションと /OpenAction の名前付きの行き先も解決する', () => {
    const missing = outlinesOf(inv).items[2];
    expect(missing.action).toBe('GoTo');
    const open = inv.openAction as ActionInfo;
    expect(open).toMatchObject({ type: 'GoTo', page: 2, named: 'chap1' });
    expect(open.namedResolution).toEqual({ status: 'resolved', via: 'name-tree' });
  });

  it('SPEC-READER-INSPECT-CATALOG-002: 定義されていない名前は not_found と理由を返す', () => {
    const item = outlinesOf(inv).items[2];
    expect(item.page).toBeNull();
    expect(item.named).toBe('missing');
    expect(item.namedResolution?.status).toBe('not_found');
  });

  it('SPEC-READER-INSPECT-CATALOG-002: 行き先がこの文書のページを指さない名前は not_a_page と理由を返す', () => {
    const item = outlinesOf(inv).items[3];
    expect(item.page).toBeNull();
    expect(item.namedResolution?.status).toBe('not_a_page');
  });

  it('SPEC-READER-INSPECT-CATALOG-002: /Dests がどこにも無い文書では not_found と、定義が無いことを返す', async () => {
    const c = await inspectCatalog(specimens.noDests, { maxOutlineItems: 50 });
    const item = outlinesOf(c).items[0];
    expect(item.page).toBeNull();
    expect(item.namedResolution).toMatchObject({ status: 'not_found' });
    expect((item.namedResolution as { reason: string }).reason).toContain(
      'defines no named destinations',
    );
  });

  it('SPEC-READER-INSPECT-CATALOG-002: 名前木が読めないときは not_found ではなく unreadable を返す', async () => {
    const c = await inspectCatalog(specimens.brokenTree, { maxOutlineItems: 50 });
    const item = outlinesOf(c).items[0];
    expect(item.page).toBeNull();
    expect(item.namedResolution?.status).toBe('unreadable');
  });

  it('SPEC-READER-INSPECT-CATALOG-002: Markdown は解決したページと、解決できなかった理由を書く', () => {
    const md = formatCatalogMarkdown(inv);
    expect(md).toContain('Chapter 1 → p.2 (named "chap1")');
    expect(md).toContain('Missing → named "missing" — not found:');
  });
});
