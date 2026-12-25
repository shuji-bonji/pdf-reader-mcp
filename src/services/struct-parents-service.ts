/**
 * 親ツリー（ISO 32000-2 §14.7.5.4）の形と、`StructParents`・`StructParent` を持つ
 * オブジェクトの数を数える（`inspect_struct_parents`。#87）。
 *
 * 🔴 **数えるだけで、判定しない。** 「親ツリーは、内容項目であるオブジェクトごとに項目を
 * 持たなければならない」（§14.7.5.4）に照らした合否は pdf-verify-mcp の仕事である。
 *
 * 🔴 **相互参照表の全オブジェクトを走査しない。** ページ → ページの `/Annots` → ページの
 * リソースの XObject（フォームの中のリソースも）と辿る。S1000D Issue 4.2（290,178 オブジェクト）
 * で、全部を取り出すと 1.5 秒、辿ると 0.6 秒だった（2026-12-13）。その代わり、どのページからも
 * 届かないオブジェクトは数えない。数えなかった範囲は `scope.notWalked` に書く。
 *
 * 注釈の外観ストリーム（`/AP`）は辿らない。コーパス 2,913 件（構造木の根を持つもの 591 件、
 * 外観ストリーム 63 個）と Issue 4.2 に、`StructParents`・`StructParent` を持つ外観ストリームは
 * 1 つも無かった（2026-12-13）。
 */
import { asDict, get, resolved } from '@normativepdf/recover';
import { type CosDict, type CosObject, readPageTree, readParentTree } from 'normativepdf';
import { STRUCT_PARENTS_ANOMALY_LIMIT, STRUCT_PARENTS_EXAMPLE_LIMIT } from '../constants.js';
import type {
  StructParentsExample,
  StructParentsHolderKind,
  StructParentsOutcome,
  StructParentsReport,
} from '../types.js';
import {
  CATALOG_UNREADABLE_NOTE,
  lockedOut,
  missingTarget,
  openPdf,
  readCatalog,
} from './recover-service.js';
import { missingRecorder } from './signature-service.js';
import { STRUCT_TREE_LOCKED_NOTE } from './struct-tree-service.js';

/** フォーム XObject の入れ子を辿る深さの上限。自分を含むリソースで止まらなくならないため。 */
const MAX_XOBJECT_DEPTH = 16;

const WALKED = [
  'pages',
  'annotations in /Annots',
  'XObjects in page resources (nested forms included)',
];
const NOT_WALKED = [
  'objects that no page refers to',
  'annotation appearance streams',
  'patterns',
  'Type 3 glyph procedures',
];

/** `/Kids` の木（ページの木・親ツリー）の入れ子を辿る深さの上限。 */
const MAX_KIDS_DEPTH = 64;

/**
 * 読めなかったとき・構造木の根が無いとき・辿る先がファイルに無いときの、数の入っていない応答。
 * `structTreeRoot` が `true` なのは、辿る先が欠けていたとき（007）だけ。
 */
function unread(
  structTreeRoot: boolean | null,
  note: string,
  outcome: StructParentsOutcome,
): StructParentsReport {
  return {
    structTreeRoot,
    parentTree: {
      present: null,
      nodes: null,
      leaves: null,
      depth: null,
      entries: null,
      leastKey: null,
      greatestKey: null,
      nextKey: null,
      anomalies: null,
    },
    holders: {
      pages: { withStructParents: null, keyNotInParentTree: null },
      annotations: { withStructParent: null, keyNotInParentTree: null },
      xobjects: {
        walked: null,
        withStructParents: null,
        withStructParent: null,
        keyNotInParentTree: null,
      },
      withBothEntries: null,
    },
    keysHeldByMoreThanOneObject: null,
    examples: [],
    scope: { walked: [], notWalked: [], pagesWalked: null, structParents: outcome },
    note,
  };
}

/** 辞書、またはストリームの辞書。 */
function dictOf(value: CosObject | null | undefined): CosDict | null {
  if (!value) return null;
  if (value.kind === 'dict') return value;
  return value.kind === 'stream' ? value.dict : null;
}

function integerOf(value: CosObject | undefined): number | null {
  return value?.kind === 'integer' ? value.value : null;
}

/** 間接参照なら、そのオブジェクト番号。直接オブジェクトなら null。 */
function objectNumberOf(value: CosObject | undefined): number | null {
  return value?.kind === 'ref' ? value.objectNumber : null;
}

export async function inspectStructParents(filePath: string): Promise<StructParentsReport> {
  const { doc, scope } = await openPdf(filePath);
  if (lockedOut(scope)) {
    return unread(null, STRUCT_TREE_LOCKED_NOTE, {
      status: 'failed',
      code: 'ENCRYPTED_PDF',
      reason: 'The document is encrypted and the key could not be derived.',
    });
  }
  const { catalog, unreadable } = await readCatalog(doc);
  if (unreadable) {
    return unread(null, CATALOG_UNREADABLE_NOTE, {
      status: 'failed',
      code: 'INVALID_PDF',
      reason: 'The document catalog could not be read.',
    });
  }

  const rootRaw = get(catalog, 'StructTreeRoot');
  // 009: 作り直した相互参照表で、構造木の根の参照先がファイルに無い。「根が無い」とは答えない。
  const missingRoot = await missingTarget(doc, scope, rootRaw);
  if (missingRoot !== null) {
    return unread(
      null,
      'The catalog refers to a structure tree root (/StructTreeRoot), but the file has no ' +
        `readable cross-reference table and object ${missingRoot} that it refers to is not in ` +
        'the file (the file may be cut short), so the structure tree root could not be read. ' +
        'This is not a document without a structural parent tree: what it has is unknown.',
      {
        status: 'failed',
        code: 'INVALID_PDF',
        reason:
          'The file has no readable cross-reference table (ISO 32000-2 §7.5.4, §7.5.5), and ' +
          `object ${missingRoot} that the catalog refers to as /StructTreeRoot is not in the file.`,
        missingObjects: [missingRoot],
      },
    );
  }
  const root = asDict(await resolved(doc, rootRaw));
  if (rootRaw === undefined || root === null) {
    return unread(
      false,
      'The catalog has no /StructTreeRoot, so there is no structural parent tree to read.',
      { status: 'read' },
    );
  }

  // 作り直した相互参照表で読んだときだけ、辿る先がファイルに無いことを記録する（007）。
  // 読める相互参照表のあるファイルでは、参照先の無い参照は、これまでどおり数えない。
  const missing = new Set<number>();
  const record = missingRecorder(doc, scope.reconstructed, missing);
  /** `/Kids` の木を辿り、参照先の無い節を記録する（ページの木・親ツリー）。 */
  const recordKids = async (raw: CosObject | undefined): Promise<void> => {
    if (!record || raw === undefined) return;
    const seenNodes = new Set<number>();
    const walk = async (value: CosObject, depth: number): Promise<void> => {
      if (depth > MAX_KIDS_DEPTH) return;
      await record(value);
      const number = objectNumberOf(value);
      if (number !== null) {
        if (seenNodes.has(number)) return;
        seenNodes.add(number);
      }
      const kids = await resolved(doc, get(asDict(await resolved(doc, value)), 'Kids'));
      if (kids?.kind !== 'array') return;
      for (const kid of kids.items) await walk(kid, depth + 1);
    };
    await walk(raw, 0);
  };
  await recordKids(get(root, 'ParentTree'));
  await recordKids(get(catalog, 'Pages'));

  const parentTree = await readParentTree(doc, rootRaw);
  const present = get(root, 'ParentTree') !== undefined && parentTree.reached;
  const keys = new Set(parentTree.tree.entries.map((entry) => entry.key));

  const holdersOfKey = new Map<number, number>();
  const examples: StructParentsExample[] = [];
  const count = {
    page: { n: 0, missing: 0 },
    annotation: { n: 0, missing: 0 },
    xobjectParents: 0,
    xobjectParent: 0,
    xobjectMissing: 0,
    xobjectsWalked: 0,
    both: 0,
  };

  /** 鍵を 1 つ記録する。親ツリーに無ければ、先頭の決まった件数だけ例に残す。 */
  const note = (
    kind: StructParentsHolderKind,
    key: number,
    page: number,
    objectNumber: number | null,
  ): boolean => {
    holdersOfKey.set(key, (holdersOfKey.get(key) ?? 0) + 1);
    if (keys.has(key)) return false;
    if (examples.length < STRUCT_PARENTS_EXAMPLE_LIMIT) {
      examples.push({ kind, page, objectNumber, key });
    }
    return true;
  };

  const pages = (await readPageTree(doc)).pages;

  // 1. ページ（`StructParents`）
  for (const page of pages) {
    const parents = integerOf(get(page.dict, 'StructParents'));
    const parent = integerOf(get(page.dict, 'StructParent'));
    if (parents !== null && parent !== null) count.both++;
    if (parents === null) continue;
    count.page.n++;
    if (note('page', parents, page.index + 1, page.ref?.objectNumber ?? null)) count.page.missing++;
  }

  // 2. ページの `/Annots` の注釈（`StructParent`）
  for (const page of pages) {
    const annotsRaw = get(page.dict, 'Annots');
    if (record && annotsRaw !== undefined) await record(annotsRaw);
    const annots = await resolved(doc, annotsRaw);
    if (annots?.kind !== 'array') continue;
    for (const item of annots.items) {
      if (record) await record(item);
      const annotation = asDict(await resolved(doc, item));
      if (!annotation) continue;
      const parent = integerOf(get(annotation, 'StructParent'));
      if (parent !== null && integerOf(get(annotation, 'StructParents')) !== null) count.both++;
      if (parent === null) continue;
      count.annotation.n++;
      if (note('annotation', parent, page.index + 1, objectNumberOf(item))) {
        count.annotation.missing++;
      }
    }
  }

  // 3. ページのリソースの XObject（フォーム XObject の中のリソースも）
  const seen = new Set<number>();
  const walkResources = async (
    resources: CosObject | undefined,
    page: number,
    depth: number,
  ): Promise<void> => {
    if (resources === undefined || depth > MAX_XOBJECT_DEPTH) return;
    if (record) await record(resources);
    const xobjectsRaw = get(asDict(await resolved(doc, resources)), 'XObject');
    if (record && xobjectsRaw !== undefined) await record(xobjectsRaw);
    const xobjects = asDict(await resolved(doc, xobjectsRaw));
    if (!xobjects) return;
    for (const value of xobjects.entries.values()) {
      if (record) await record(value);
      const number = objectNumberOf(value);
      if (number !== null) {
        if (seen.has(number)) continue;
        seen.add(number);
      }
      const xobject = dictOf(await resolved(doc, value));
      if (!xobject) continue;
      count.xobjectsWalked++;
      const parents = integerOf(get(xobject, 'StructParents'));
      const parent = integerOf(get(xobject, 'StructParent'));
      if (parents !== null && parent !== null) count.both++;
      if (parents !== null) {
        count.xobjectParents++;
        if (note('xobject', parents, page, number)) count.xobjectMissing++;
      }
      if (parent !== null) {
        count.xobjectParent++;
        if (note('xobject', parent, page, number)) count.xobjectMissing++;
      }
      const subtype = get(xobject, 'Subtype');
      if (subtype?.kind === 'name' && subtype.value === 'Form') {
        await walkResources(get(xobject, 'Resources'), page, depth + 1);
      }
    }
  };
  for (const page of pages) {
    // `/Resources` は継承できる（§7.7.3.4）。いちばん近い祖先のものを使う
    let resources = get(page.dict, 'Resources');
    for (const ancestor of page.ancestors) {
      if (resources !== undefined) break;
      resources = get(ancestor, 'Resources');
    }
    await walkResources(resources, page.index + 1, 0);
  }

  // 途中で切れたファイルで、辿る先がファイルに無いときは数を言わない（007・pdf-agent-stack#79）
  if (missing.size > 0) {
    const missingObjects = [...missing].sort((a, b) => a - b);
    const list = missingObjects.join(', ');
    const one = missingObjects.length === 1;
    return unread(
      true,
      'The file has no readable cross-reference table and the pages, annotations, XObjects or ' +
        `parent tree nodes that were to be walked include object${one ? '' : 's'} ${list}, which ` +
        `${one ? 'is' : 'are'} not in the file (the file appears to be cut short), so the links ` +
        'into the parent tree could not all be counted. This is not a document whose objects ' +
        'lack those links.',
      {
        status: 'failed',
        code: 'INVALID_PDF',
        reason:
          'The file has no readable cross-reference table (ISO 32000-2 §7.5.4, §7.5.5), and ' +
          `object${one ? '' : 's'} ${list} that ${one ? 'was' : 'were'} to be walked ` +
          `${one ? 'is' : 'are'} not in the file.`,
        missingObjects,
      },
    );
  }

  const notInTree = count.page.missing + count.annotation.missing + count.xobjectMissing;
  const report: StructParentsReport = {
    structTreeRoot: true,
    parentTree: {
      present,
      nodes: parentTree.tree.nodeCount,
      leaves: parentTree.tree.leafCount,
      depth: parentTree.tree.depth,
      entries: parentTree.tree.entries.length,
      leastKey: parentTree.tree.least,
      greatestKey: parentTree.tree.greatest,
      nextKey: parentTree.nextKey,
      anomalies: {
        total: parentTree.anomalies.length,
        items: parentTree.anomalies.slice(0, STRUCT_PARENTS_ANOMALY_LIMIT).map((anomaly) => ({
          kind: anomaly.kind,
          objectNumber: anomaly.ref?.objectNumber ?? null,
          message: anomaly.message,
        })),
      },
    },
    holders: {
      pages: { withStructParents: count.page.n, keyNotInParentTree: count.page.missing },
      annotations: {
        withStructParent: count.annotation.n,
        keyNotInParentTree: count.annotation.missing,
      },
      xobjects: {
        walked: count.xobjectsWalked,
        withStructParents: count.xobjectParents,
        withStructParent: count.xobjectParent,
        keyNotInParentTree: count.xobjectMissing,
      },
      withBothEntries: count.both,
    },
    keysHeldByMoreThanOneObject: [...holdersOfKey.values()].filter((n) => n > 1).length,
    examples,
    scope: {
      walked: WALKED,
      notWalked: NOT_WALKED,
      pagesWalked: pages.length,
      structParents: { status: 'read' },
    },
  };
  if (notInTree > 0 || !present) {
    report.note =
      `${notInTree} object(s) carry a StructParents / StructParent key that is not in the parent tree` +
      (present ? '' : ' (the structure tree root has no readable /ParentTree)') +
      '. This is an observation: ISO 32000-2 §14.7.5.4 says the parent tree shall contain an entry ' +
      'for each such object, and whether this file meets it is for pdf-verify-mcp to decide. ' +
      'Only objects reached from a page were counted (see scope).';
  }
  return report;
}
