/**
 * 名前付きの行き先（ISO 32000-2 §12.3.2.4）をページ番号に解決する（#68）。
 *
 * ## 引く場所（§12.3.2.4）
 *
 * - PDF 1.1: 目録の `/Dests` 辞書。キーは名前、値は行き先の配列か、`/D` を持つ辞書。
 * - PDF 1.2 以降: 名前辞書（§7.7.4）の `/Dests` の名前木（§7.9.6）。キーは文字列、値は同じ 2 形。
 *
 * 比べ方は Annex J.3.3（文字列はエスケープを展開したバイト列）・J.3.4（名前は `#xx` を
 * 展開したバイト列）の単純なバイト比較。名前木のキーもバイト単位で比べる（§7.9.6）。
 *
 * 名前は目録の `/Dests` から、文字列は名前木から先に引き、見つからなければもう一方も引く。
 * 規格の書き方（名前 = 1.1、文字列 = 1.2）どおりに作られていない文書が実在するため。
 * どちらで引けたかは `via` に書く。
 *
 * 🔴 「行き先が無い」と「引けなかった」を分ける。`/Dests` が読めなかった（参照が解決できない・
 * 暗号化の鍵が導けない）のに `not_found` と書くと、読めなかったことが「定義されていない」の
 * 顔をする。
 */

import {
  asArray,
  asDict,
  asRef,
  get,
  refKey,
  resolved,
  tryGet,
  tryResolve,
} from '@normativepdf/recover';
import type { CosDict, CosObject, PdfDocument } from 'normativepdf';
import type { NamedDestinationResolution } from '../types.js';

/** 名前木の葉の数の上限。環や巨大な木で止まらないようにする。 */
const MAX_NAME_TREE_LEAVES = 200_000;

type Table =
  | { status: 'absent' }
  | { status: 'unreadable'; reason: string }
  | { status: 'read'; entries: Map<string, CosObject | undefined>; complete: boolean };

/** バイト列を Map のキーにする（1 バイト = 1 文字）。 */
function byteKey(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('latin1');
}

/** 名前・文字列の比較に使うバイト列（J.3.3・J.3.4）。それ以外は null。 */
export function destinationKey(dest: CosObject | null | undefined): string | null {
  if (!dest) return null;
  if (dest.kind === 'string') return byteKey(dest.bytes);
  // 名前は `#xx` を展開したバイト列を UTF-8 として読んだ値で持たれている。バイト列に戻す。
  if (dest.kind === 'name') return byteKey(Buffer.from(dest.value, 'utf8'));
  return null;
}

/**
 * 1 つの文書の名前付きの行き先を引く。2 つの表は、最初に引かれたときに 1 回だけ読む。
 */
export class NamedDestinations {
  private catalogDests: Promise<Table> | null = null;
  private nameTree: Promise<Table> | null = null;

  constructor(
    private readonly doc: PdfDocument,
    private readonly catalog: CosDict,
    private readonly pageIndex: Map<string, number>,
  ) {}

  /** 名前付きの行き先を解決する。`dest` が名前でも文字列でもなければ null。 */
  async resolve(dest: CosObject | null | undefined): Promise<{
    page: number | null;
    resolution: NamedDestinationResolution;
  } | null> {
    const key = destinationKey(dest);
    if (key === null || !dest) return null;

    const sources: Array<['catalog-dests' | 'name-tree', () => Promise<Table>]> = [
      ['catalog-dests', () => this.readCatalogDests()],
      ['name-tree', () => this.readNameTree()],
    ];
    if (dest.kind === 'string') sources.reverse();

    const unreadable: string[] = [];
    const looked: string[] = [];
    for (const [via, read] of sources) {
      const table = await read();
      if (table.status === 'absent') continue;
      if (table.status === 'unreadable') {
        unreadable.push(table.reason);
        continue;
      }
      looked.push(via === 'catalog-dests' ? 'the catalog /Dests' : 'the /Names /Dests name tree');
      if (!table.entries.has(key)) {
        if (!table.complete) {
          unreadable.push(
            `the /Dests name tree has more than ${MAX_NAME_TREE_LEAVES} entries or unreadable nodes, and the name was not among those read`,
          );
        }
        continue;
      }
      return this.toPage(table.entries.get(key), via);
    }

    if (unreadable.length > 0) {
      return { page: null, resolution: { status: 'unreadable', reason: unreadable.join('; ') } };
    }
    return {
      page: null,
      resolution: {
        status: 'not_found',
        reason:
          looked.length === 0
            ? 'the document defines no named destinations (neither the catalog /Dests nor /Names /Dests is present, ISO 32000-2 §12.3.2.4)'
            : `the name is not defined in ${looked.join(' or ')}`,
      },
    };
  }

  /** 表の値（行き先の配列か、`/D` を持つ辞書）からページ番号を引く。 */
  private async toPage(
    value: CosObject | undefined,
    via: 'catalog-dests' | 'name-tree',
  ): Promise<{ page: number | null; resolution: NamedDestinationResolution }> {
    const lookup = await tryResolve(this.doc, value);
    if (lookup.unreadable) {
      return {
        page: null,
        resolution: { status: 'unreadable', reason: 'the destination value could not be resolved' },
      };
    }
    let array = asArray(lookup.value);
    const dict = asDict(lookup.value);
    if (!array && dict) array = asArray(await resolved(this.doc, get(dict, 'D')));
    if (!array || array.items.length === 0) {
      return {
        page: null,
        resolution: {
          status: 'not_a_page',
          reason: 'the name maps to neither a destination array nor a dictionary with /D',
        },
      };
    }
    if (this.pageIndex.size === 0) {
      return {
        page: null,
        resolution: { status: 'unreadable', reason: 'the page tree could not be read' },
      };
    }
    const ref = asRef(array.items[0]);
    const page = ref ? (this.pageIndex.get(refKey(ref)) ?? null) : null;
    if (page === null) {
      return {
        page: null,
        resolution: {
          status: 'not_a_page',
          reason: ref
            ? `the destination names ${refKey(ref)}, which is not a page in this document's page tree`
            : 'the destination does not begin with a page reference (ISO 32000-2 Table 149)',
        },
      };
    }
    return { page, resolution: { status: 'resolved', via } };
  }

  private readCatalogDests(): Promise<Table> {
    this.catalogDests ??= (async (): Promise<Table> => {
      if (!this.catalog.entries.has('Dests')) return { status: 'absent' };
      const lookup = await tryGet(this.doc, this.catalog, 'Dests');
      const dict = asDict(lookup.value);
      if (lookup.unreadable || !dict) {
        return { status: 'unreadable', reason: 'the catalog /Dests could not be read' };
      }
      const entries = new Map<string, CosObject | undefined>();
      for (const [name, value] of dict.entries) {
        entries.set(byteKey(Buffer.from(name, 'utf8')), value);
      }
      return { status: 'read', entries, complete: true };
    })();
    return this.catalogDests;
  }

  private readNameTree(): Promise<Table> {
    this.nameTree ??= (async (): Promise<Table> => {
      if (!this.catalog.entries.has('Names')) return { status: 'absent' };
      const namesLookup = await tryGet(this.doc, this.catalog, 'Names');
      const names = asDict(namesLookup.value);
      if (namesLookup.unreadable || !names) {
        return { status: 'unreadable', reason: 'the catalog /Names could not be read' };
      }
      if (!names.entries.has('Dests')) return { status: 'absent' };
      const rootLookup = await tryGet(this.doc, names, 'Dests');
      const root = asDict(rootLookup.value);
      if (rootLookup.unreadable || !root) {
        return { status: 'unreadable', reason: 'the /Names /Dests name tree could not be read' };
      }
      return this.collect(root);
    })();
    return this.nameTree;
  }

  /** 名前木（§7.9.6）の葉をすべて集める。読めない節点があれば complete を false にする。 */
  private async collect(root: CosDict): Promise<Table> {
    const entries = new Map<string, CosObject | undefined>();
    let complete = true;
    const seen = new Set<string>();
    const visit = async (node: CosDict): Promise<void> => {
      if (entries.size >= MAX_NAME_TREE_LEAVES) {
        complete = false;
        return;
      }
      const pairs = asArray(await resolved(this.doc, get(node, 'Names')));
      if (pairs) {
        for (let i = 0; i + 1 < pairs.items.length; i += 2) {
          if (entries.size >= MAX_NAME_TREE_LEAVES) {
            complete = false;
            return;
          }
          const key = destinationKey(await resolved(this.doc, pairs.items[i]));
          if (key === null) {
            complete = false;
            continue;
          }
          // §7.9.6: キーは重ならない。重なっていたら最初のものを使う。
          if (!entries.has(key)) entries.set(key, pairs.items[i + 1]);
        }
      }
      const kids = asArray(await resolved(this.doc, get(node, 'Kids')));
      for (const kid of kids?.items ?? []) {
        const ref = asRef(kid);
        if (ref) {
          const k = refKey(ref);
          if (seen.has(k)) continue;
          seen.add(k);
        }
        const lookup = await tryResolve(this.doc, kid);
        const child = asDict(lookup.value);
        if (lookup.unreadable || !child) {
          complete = false;
          continue;
        }
        await visit(child);
      }
    };
    await visit(root);
    return { status: 'read', entries, complete };
  }
}
