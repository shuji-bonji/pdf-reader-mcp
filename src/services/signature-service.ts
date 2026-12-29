/**
 * 署名フィールドの**構造**を読む（`inspect_signatures`）。
 *
 * 🔴 **暗号的な検証はしない。** 「この署名は有効か」は pdf-verify-mcp の
 * `verify_signatures` が答える。ここが答えるのは「フォームにどんな署名
 * フィールドがあり、値が入っているか」だけで、family の切り分けは前から
 * そうなっている（ツールの description にも書いてある）。
 *
 * 読む範囲は §12.7.4.2 のフォームフィールドの木である: 目録の `/AcroForm`
 * → `/Fields` → `/Kids`。文書の中に散らばっている `/FT /Sig` の辞書を
 * 数え上げるのとは**別の問い**で、そちらは「フォームに繋がっていない孤児」
 * まで拾う（pdf-verify-mcp の `collectFieldNames` がその読み方をする）。
 *
 * ## S4（2026-08-31）で変わったこと
 *
 * pdf-lib の `PDFAcroForm.getAllFields()` を自前に置き換えた。範囲は合わせて
 * ある（下のコメント参照）が、**見張りを 2 枚足した**。pdf-lib 版には 1 枚も
 * 無く、`/Kids` や `/Parent` が循環している文書では再帰が止まらない。
 * 止まらないのは例外ではないので try/catch にも試験の timeout にも掛からない
 * —— サーバは以後どの呼び出しにも答えなくなる（0.14.0 の `render_page` と
 * S2 の構造木で 2 度踏んだ形である）。
 */

import {
  asArray,
  asDict,
  asRef,
  get,
  nameOf,
  refKey,
  resolved,
  textOf,
  tryResolve,
} from '@normativepdf/recover';
import { type CosDict, type CosObject, type PdfDocument, readPageTree } from 'normativepdf';
import type {
  SignatureFieldInfo,
  SignatureFieldsOutcome,
  SignatureOutsideFormInfo,
  SignaturesAnalysis,
} from '../types.js';
import { lockedOut, openPdf, readCatalog } from './recover-service.js';

/**
 * 名前を持たない枝を降りる深さの上限。
 *
 * 参照番号の見張り（`ancestors`）は**番号を持つ枝**の循環しか止められない。
 * `/Kids` に直接辞書が書かれていると番号が無いので素通りする。
 * 実文書を切っていないことは A/B で測る（フォームの入れ子は数段しかない）。
 */
const MAX_FIELD_DEPTH = 64;

/** 走査中の 1 フィールド。`name` は §12.7.4.2 の完全修飾名。 */
interface WalkedField {
  dict: CosDict;
  /** 間接参照で届いたときの参照の鍵（`refKey`）。木の外の署名を見分けるのに使う（002） */
  ref: string | null;
  /** 祖先の `/T` を `.` で繋いだ名前（pdf-lib の `getFullyQualifiedName` と同じ）。 */
  name: string | null;
}

/**
 * フィールドの木を降りる間に、参照先が見つからなかったオブジェクト番号を集める
 * （SPEC-READER-INSPECT-SIGNATURES-004）。
 *
 * 🔴 **相互参照表を作り直したときだけ数える。** §7.3.10 は、定義されていないオブジェクトへの
 * 参照を null オブジェクトとして扱うよう求めている（normativepdf の `PdfDocument.get` も
 * そう読む）。正しく書かれたファイルでは、参照先が無いことは「フィールドが無い」と同じである。
 * 表が無く、ファイルの中の `N G obj` を数え上げて作った表で読んだときだけ、
 * 参照先が無いことを「途中で切れたので読めなかった」と読む。
 */
export type MissingRecorder = ((value: CosObject) => Promise<void>) | null;

export function missingRecorder(
  doc: PdfDocument,
  reconstructed: boolean,
  into: Set<number>,
): MissingRecorder {
  if (!reconstructed) return null;
  return async (value: CosObject) => {
    const ref = asRef(value);
    if (!ref) return;
    const lookup = await tryResolve(doc, value);
    if (lookup.unreadable || lookup.value === null || lookup.value.kind === 'null') {
      into.add(ref.objectNumber);
    }
  };
}

/**
 * Analyze digital signature fields.
 */
export async function analyzeSignatures(filePath: string): Promise<SignaturesAnalysis> {
  const { doc, scope } = await openPdf(filePath);

  // 🔴 **「AcroForm が無い」と言う前に、目録が読めたかを見る。**
  // 鍵が導けないと目録も読めないので（ADR-0008）、`AcroForm` を引くと必ず
  // 空になる。そこで「署名フィールドは 0 個」と答えると、署名されている文書を
  // 「署名されていない」と報告することになる。pdf-lib 版はこれを言っていた。
  if (lockedOut(scope)) {
    return {
      // SPEC-READER-INSPECT-SIGNATURES-007: 探せなかったので、0 ではなく null
      totalFields: null,
      signedCount: null,
      unsignedCount: null,
      fields: null,
      signaturesOutsideForm: [],
      scope: {
        signatureFields: {
          status: 'failed',
          code: 'ENCRYPTED_PDF',
          reason: 'The document is encrypted and the key could not be derived.',
        },
      },
      note:
        'The document is encrypted and the key could not be derived from the empty user ' +
        'password (ISO 32000-2 §7.6.4.3), so the catalogue could not be read and no ' +
        'signature field could be looked for. This is not a document without signatures.',
    };
  }

  // 🔴 catalog を読めないときも「AcroForm が無い」と言わない（#50）。数は鍵の件と同じ形
  const { catalog, unreadable } = await readCatalog(doc);
  if (unreadable) {
    return {
      // SPEC-READER-INSPECT-SIGNATURES-007: 探せなかったので、0 ではなく null
      totalFields: null,
      signedCount: null,
      unsignedCount: null,
      fields: null,
      signaturesOutsideForm: [],
      scope: {
        signatureFields: {
          status: 'failed',
          code: 'INVALID_PDF',
          reason: 'The document catalog could not be read.',
        },
      },
      note:
        "The document catalog (the dictionary the trailer's /Root points to, ISO 32000-2 §7.7.2) " +
        'could not be read, so no signature field could be looked for. ' +
        'This is not a document without signatures.',
    };
  }
  const acroForm = asDict(await resolved(doc, get(catalog, 'AcroForm')));
  const missing = new Set<number>();
  const record = missingRecorder(doc, scope.reconstructed, missing);
  const walked = acroForm ? await walkFields(doc, acroForm, record) : [];

  // 🔴 途中で切れたファイルで、フィールドの参照先が無いときは数を言わない（004・#79）。
  //    0.43.0 までは /Fields [4 0 R] の 4 番が無いファイルに totalFields: 0 を返し、
  //    署名の無い文書と同じ値になっていた
  if (missing.size > 0) {
    const missingObjects = [...missing].sort((a, b) => a - b);
    const list = missingObjects.join(', ');
    return {
      totalFields: null,
      signedCount: null,
      unsignedCount: null,
      fields: null,
      signaturesOutsideForm: [],
      scope: {
        signatureFields: {
          status: 'failed',
          code: 'INVALID_PDF',
          reason:
            `The file has no readable cross-reference table (ISO 32000-2 §7.5.4, §7.5.5), and ` +
            `object${missingObjects.length === 1 ? '' : 's'} ${list} referenced from /AcroForm ` +
            `/Fields or /Kids ${missingObjects.length === 1 ? 'is' : 'are'} not in the file.`,
          missingObjects,
        },
      },
      note:
        `The file has no readable cross-reference table and the form field tree points to ` +
        `object${missingObjects.length === 1 ? '' : 's'} ${list} that ${missingObjects.length === 1 ? 'is' : 'are'} not in the file ` +
        '(the file appears to be cut short), so the signature fields could not all be looked for. ' +
        'This is not a document without signatures. Cryptographic signature verification is not performed.',
    };
  }

  const fields: SignatureFieldInfo[] = [];
  for (const field of walked) {
    // Signature fields only (ISO 32000-2 §12.7.5.5: FT shall be Sig).
    // 🔴 `/FT` は継承する属性だが、pdf-lib 版はこの辞書のものしか見ていなかった。
    // 継承を足すと拾う件数が変わるので、撤去の A/B に別の変更が混ざる。
    // そこは変えていない —— 継承を読むかは S4 のあとの別の問いである。
    if (nameOf(await resolved(doc, get(field.dict, 'FT'))) !== 'Sig') continue;
    fields.push(await describeField(doc, field.dict, field.name ?? '(unnamed)'));
  }

  // 🔴 フォームの木から届かない署名も報告する（SPEC-READER-INSPECT-SIGNATURES-002・#122）。
  //    0.43.0 までは /AcroForm の無い署名付きの文書を「No AcroForm found」とだけ答え、
  //    writer・verify が 1 と数える署名を、署名の無い文書のように見せていた
  const reachable = new Set<string>();
  for (const field of walked) if (field.ref) reachable.add(field.ref);
  const outside = await signaturesOutsideForm(doc, reachable);

  const signedCount = fields.filter((f) => f.isSigned).length;
  const base = acroForm
    ? 'Cryptographic signature verification is not performed. Only field structure is inspected.'
    : 'No AcroForm found in the document.';
  return {
    totalFields: fields.length,
    signedCount,
    unsignedCount: fields.length - signedCount,
    fields,
    signaturesOutsideForm: outside,
    scope: { signatureFields: { status: 'read' } satisfies SignatureFieldsOutcome },
    note:
      outside.length === 0
        ? base
        : `${base} ${outsideNote(outside.length, acroForm !== undefined && acroForm !== null)}`,
  };
}

/** 木の外の署名があることを書く文（SPEC-READER-INSPECT-SIGNATURES-003） */
function outsideNote(count: number, hasAcroForm: boolean): string {
  const what = `${count} signature widget${count === 1 ? '' : 's'} (/FT /Sig) on the pages`;
  const where = hasAcroForm
    ? 'cannot be reached from /AcroForm /Fields'
    : 'exist although the catalog has no /AcroForm';
  return (
    `However, ${what} ${where} (ISO 32000-2 §12.7.3), so they are not fields of the interactive ` +
    'form and are not counted in totalFields. They are listed in signaturesOutsideForm. ' +
    'This is not a document without signatures. Cryptographic signature verification is not performed.'
  );
}

/** 署名フィールド（または木の外のウィジェット）の 1 項目を読む */
async function describeField(
  doc: PdfDocument,
  dict: CosDict,
  fieldName: string,
): Promise<SignatureFieldInfo> {
  const vObj = get(dict, 'V');
  let isSigned = false;
  let signerName: string | null = null;
  let reason: string | null = null;
  let location: string | null = null;
  let contactInfo: string | null = null;
  let signingTime: string | null = null;
  let filter: string | null = null;
  let subFilter: string | null = null;

  // If V exists, the field has been signed
  if (vObj !== undefined) {
    isSigned = true;
    const sigDict = asDict(await resolved(doc, vObj));
    if (sigDict) {
      // 🔴 pdf-lib 版はここで参照を解決していなかった（`dict.get`）。
      // 署名辞書の中の文字列が間接参照で書かれている文書では null になる。
      // そこは変えていない。
      signerName = directText(sigDict, 'Name');
      reason = directText(sigDict, 'Reason');
      location = directText(sigDict, 'Location');
      contactInfo = directText(sigDict, 'ContactInfo');
      signingTime = directText(sigDict, 'M');
      filter = nameOf(await resolved(doc, get(sigDict, 'Filter')));
      subFilter = nameOf(await resolved(doc, get(sigDict, 'SubFilter')));
    }
  }

  return {
    fieldName,
    isSigned,
    signerName,
    reason,
    location,
    contactInfo,
    signingTime,
    filter,
    subFilter,
  };
}

/**
 * 各ページの `/Annots` から、`/FT` が `Sig`（自身か `/Parent` の祖先の値）のウィジェットで、
 * フォームの木（`reachable`）から届かないものを集める（SPEC-READER-INSPECT-SIGNATURES-002）。
 *
 * 読むのはページの木と `/Annots` だけで、全オブジェクトは走査しない（範囲ごとの読みのまま）。
 * どのページにも付いていない署名辞書は拾わない —— それは verify の `verify_signatures` の範囲。
 * `/Parent` をたどる深さと循環は `walkFields` と同じく見張る。
 */
async function signaturesOutsideForm(
  doc: PdfDocument,
  reachable: ReadonlySet<string>,
): Promise<SignatureOutsideFormInfo[]> {
  const tree = await readPageTree(doc).catch(() => null);
  if (!tree) return [];
  const out: SignatureOutsideFormInfo[] = [];
  const listed = new Set<string>();
  for (const page of tree.pages) {
    const annots = asArray(await resolved(doc, get(page.dict, 'Annots')).catch(() => null));
    if (!annots) continue;
    for (const entry of annots.items) {
      const ref = asRef(entry);
      const key = ref ? refKey(ref) : null;
      if (key && (reachable.has(key) || listed.has(key))) continue;
      const dict = asDict(await resolved(doc, entry).catch(() => null));
      if (!dict || nameOf(await resolved(doc, get(dict, 'Subtype'))) !== 'Widget') continue;
      const chain = await parentChain(doc, dict);
      if (chain.refs.some((r) => reachable.has(r))) continue;
      if (chain.fieldType !== 'Sig') continue;
      if (key) listed.add(key);
      // ウィジェットが端末フィールドと別の辞書のとき（§12.7.4.1 の /Kids の形）、/V は端末フィールドにある
      const info = await describeField(doc, chain.field ?? dict, chain.name ?? '(unnamed)');
      out.push({ ...info, page: page.index + 1, objectNumber: ref ? ref.objectNumber : null });
    }
  }
  return out;
}

/** ウィジェットから `/Parent` をたどり、祖先の参照・継承した `/FT`・完全修飾名を返す */
async function parentChain(
  doc: PdfDocument,
  widget: CosDict,
): Promise<{
  refs: string[];
  fieldType: string | null;
  name: string | null;
  field: CosDict | null;
}> {
  const refs: string[] = [];
  let field: CosDict | null = null;
  const names: string[] = [];
  let fieldType: string | null = null;
  let current: CosDict | null = widget;
  for (let depth = 0; current && depth <= MAX_FIELD_DEPTH; depth++) {
    fieldType ??= nameOf(await resolved(doc, get(current, 'FT')));
    const partial = textOf(await resolved(doc, get(current, 'T')));
    if (partial !== null) {
      names.unshift(partial);
      field ??= current;
    }
    const parent: CosObject | undefined = get(current, 'Parent');
    const parentRef = parent ? asRef(parent) : null;
    if (!parent) break;
    if (parentRef) {
      const key = refKey(parentRef);
      if (refs.includes(key)) break;
      refs.push(key);
    }
    current = asDict(await resolved(doc, parent).catch(() => null));
  }
  return { refs, fieldType, name: names.length > 0 ? names.join('.') : null, field };
}

/**
 * `/Fields` から木を降り、通ったフィールドを**親も子も**返す（§12.7.4.2）。
 *
 * pdf-lib の `getAllFields()` と範囲を合わせてある:
 *
 *  - `/Fields` の要素は辞書でなければ落とす
 *  - **「非端末」の判定は `/Kids` の要素が `/T` を持つかどうか**である。
 *    `/Kids` があっても、その要素が `/T` を持たなければウィジェット注釈と
 *    みなして降りない（§12.7.4.1: 1 つのフィールドが複数の注釈を持つ形）
 *  - `/Kids` の要素は**間接参照で書かれた辞書だけ**を降りる。直接辞書の子は
 *    pdf-lib が落としていたので、ここでも落とす
 */
async function walkFields(
  doc: PdfDocument,
  acroForm: CosDict,
  record: MissingRecorder,
): Promise<WalkedField[]> {
  const out: WalkedField[] = [];
  const fieldsEntry = get(acroForm, 'Fields');
  if (fieldsEntry && record) await record(fieldsEntry);
  const roots = asArray(await resolved(doc, fieldsEntry));
  if (!roots) return out;

  for (const entry of roots.items) {
    if (record) await record(entry);
    const dict = asDict(await resolved(doc, entry));
    if (!dict) continue;
    // 🔴 根そのものを見張りに入れてから降りる。入れ忘れると、根に戻る循環が
    // 1 周だけ通って同じフィールドが 2 回出る（止まりはするので、
    // 「見張りが効いている」と読めてしまう）。
    const seen = new Set<string>();
    if (entry.kind === 'ref') seen.add(refKey(entry));
    await descend(
      doc,
      dict,
      entry.kind === 'ref' ? refKey(entry) : null,
      null,
      seen,
      0,
      out,
      record,
    );
  }
  return out;
}

async function descend(
  doc: PdfDocument,
  dict: CosDict,
  ref: string | null,
  parentName: string | null,
  /** この枝で通った参照番号。**枝ごと**に見張るので、非循環の文書では出力が変わらない。 */
  ancestors: ReadonlySet<string>,
  depth: number,
  out: WalkedField[],
  record: MissingRecorder,
): Promise<void> {
  if (depth > MAX_FIELD_DEPTH) return;

  const partial = textOf(await resolved(doc, get(dict, 'T')));
  // pdf-lib の `getFullyQualifiedName()`: 親があれば `親.自分`、無ければ自分の `/T`。
  const name = parentName === null ? partial : `${parentName}.${partial}`;
  out.push({ dict, ref, name });

  const kidsEntry = get(dict, 'Kids');
  if (kidsEntry && record) await record(kidsEntry);
  const kids = asArray(await resolved(doc, kidsEntry));
  if (!kids) return;
  // 参照先が無い子は、フィールドかウィジェットか分からないので、どちらでも数える（004）
  if (record) for (const kid of kids.items) await record(kid);

  // 「非端末か」= /Kids の要素のどれかが /T を持つ辞書か（pdf-lib と同じ判定）。
  let nonTerminal = false;
  for (const kid of kids.items) {
    const kidDict = asDict(await resolved(doc, kid));
    if (kidDict && get(kidDict, 'T') !== undefined) {
      nonTerminal = true;
      break;
    }
  }
  if (!nonTerminal) return;

  for (const kid of kids.items) {
    // pdf-lib は間接参照で書かれた子だけを降りた。
    if (kid.kind !== 'ref') continue;
    const key = refKey(kid);
    if (ancestors.has(key)) continue;
    const kidDict = asDict(await resolved(doc, kid));
    if (!kidDict) continue;
    const next = new Set(ancestors);
    next.add(key);
    await descend(doc, kidDict, key, name, next, depth + 1, out, record);
  }
}

/**
 * 辞書から**直接値**を文字列として読む。参照は解決しない。
 *
 * pdf-lib 版の `extractStringFromDict` と同じ範囲で、文字列オブジェクトと
 * 名前オブジェクトの両方を受ける（`/M` は日付文字列、`/Name` は文字列）。
 */
function directText(dict: CosDict, key: string): string | null {
  const value = get(dict, key);
  if (value === undefined) return null;
  return textOf(value) ?? nameOf(value);
}
