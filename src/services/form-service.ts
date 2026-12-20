/**
 * フォームのフィールド（名前・種類・値）を読む（`inspect_form`、SPEC-READER-INSPECT-FORM-001〜006・#83）。
 *
 * 読み方の正本は pdf-writer-mcp の `src/services/acroform-read.ts` である。本人の決定
 * （#83 のコメント、2026-12-20）により、writer に依存せず、同じ規則をここに移した。
 * 値の形は writer の `listFields` と同じで、`fill_form` の `values` にそのまま渡せる。
 *
 * | 要件 | 何を言っているか |
 * |---|---|
 * | R-12.7.4.1-1 | フィールド辞書は間接オブジェクトである（直接書かれた辞書は降りない） |
 * | R-12.7.4.1-3 〜 -5 | Table 226 / 227 の inheritable な項目は祖先から継ぐ。深さに上限を設けない |
 * | R-12.7.4.1-9 〜 -11 | `/Kids` は非終端なら子フィールド、終端なら Widget。Widget が 1 つなら併合される |
 * | R-12.7.4.2-2 | 完全修飾名は祖先の部分名を `.` で繋ぐ |
 * | R-12.7.4.2-4 | `/T` を持たない辞書はフィールドではなく Widget である |
 *
 * 🔴 **合否は言わない。** `/V` と `/AS` の食い違いは `appearanceState` を並べて返すだけで、
 * 判定は pdf-verify-mcp（#48）が行う。
 */

import {
  asArray,
  asDict,
  asRef,
  asStream,
  boolOf,
  decodedBytes,
  get,
  integerOf,
  nameOf,
  refKey,
  resolved,
  textOf,
} from '@normativepdf/recover';
import {
  type CosDict,
  type CosObject,
  type CosRef,
  decodeTextString,
  type PdfDocument,
  readPageTree,
} from 'normativepdf';
import type {
  FormAnalysis,
  FormFieldEntry,
  FormFieldKind,
  FormFieldsOutcome,
  FormFieldValue,
  FormWidgetEntry,
} from '../types.js';
import { lockedOut, openPdf, readCatalog } from './recover-service.js';
import { type MissingRecorder, missingRecorder } from './signature-service.js';

/** `/Ff` のビット位置（1 始まり）を値へ。R-12.7.4.1-6 */
const bit = (position: number): number => 2 ** (position - 1);
/** Table 227（全種別に共通） */
const FF_READ_ONLY = bit(1);
const FF_REQUIRED = bit(2);
const FF_NO_EXPORT = bit(3);
/** Table 229（ボタン） */
const FF_RADIO = bit(16);
const FF_PUSHBUTTON = bit(17);
/** Table 233（選択） */
const FF_COMBO = bit(18);

const hasFlag = (flags: number, flag: number): boolean => Math.floor(flags / flag) % 2 === 1;

/** 木を歩いて見つけた終端フィールド 1 つ */
interface TerminalField {
  name: string;
  dict: CosDict;
  widgets: Array<{ ref: CosRef | null; dict: CosDict; onState: string | null }>;
}

/** フォームのフィールドを読む */
export async function analyzeForm(filePath: string): Promise<FormAnalysis> {
  const { doc, scope } = await openPdf(filePath);

  // 鍵が導けなければ目録も読めない。「フィールドは 0 個」と答えない（005）
  if (lockedOut(scope)) {
    return notRead(
      {
        status: 'failed',
        code: 'ENCRYPTED_PDF',
        reason: 'The document is encrypted and the key could not be derived.',
      },
      'The document is encrypted and the key could not be derived from the empty user password ' +
        '(ISO 32000-2 §7.6.4.3.2), so the catalogue could not be read and no form field could be ' +
        'looked for. This is not a document without form fields.',
    );
  }

  const { catalog, unreadable } = await readCatalog(doc);
  if (unreadable || !catalog) {
    return notRead(
      { status: 'failed', code: 'INVALID_PDF', reason: 'The document catalog could not be read.' },
      "The document catalog (the dictionary the trailer's /Root points to, ISO 32000-2 §7.7.2) " +
        'could not be read, so no form field could be looked for. ' +
        'This is not a document without form fields.',
    );
  }

  const acroForm = asDict(await resolved(doc, get(catalog, 'AcroForm')));
  if (!acroForm) {
    return {
      totalFields: 0,
      fields: [],
      hasXfa: false,
      needAppearances: false,
      scope: { formFields: { status: 'read' } },
      note: 'No AcroForm found in the document (ISO 32000-2 §12.7.3).',
    };
  }

  const missing = new Set<number>();
  const record = missingRecorder(doc, scope.reconstructed, missing);
  const terminals = await walkForm(doc, acroForm, record);
  const hasXfa = isPresent(get(acroForm, 'XFA'));
  const needAppearances = boolOf(await resolved(doc, get(acroForm, 'NeedAppearances'))) === true;

  // 途中で切れたファイルで、木の参照先が無いときは数を言わない（005・pdf-agent-stack#79）
  if (missing.size > 0) {
    const missingObjects = [...missing].sort((a, b) => a - b);
    const list = missingObjects.join(', ');
    const one = missingObjects.length === 1;
    return {
      ...notRead(
        {
          status: 'failed',
          code: 'INVALID_PDF',
          reason:
            'The file has no readable cross-reference table (ISO 32000-2 §7.5.4, §7.5.5), and ' +
            `object${one ? '' : 's'} ${list} referenced from /AcroForm /Fields or /Kids ` +
            `${one ? 'is' : 'are'} not in the file.`,
          missingObjects,
        },
        'The file has no readable cross-reference table and the form field tree points to ' +
          `object${one ? '' : 's'} ${list} that ${one ? 'is' : 'are'} not in the file (the file ` +
          'appears to be cut short), so the form fields could not all be looked for. ' +
          'This is not a document without form fields.',
      ),
      hasXfa,
      needAppearances,
    };
  }

  const pageOf = await widgetPages(doc);
  const fields: FormFieldEntry[] = [];
  for (const field of terminals) fields.push(await describe(doc, field, pageOf));

  const notes: string[] = [];
  if (hasXfa) {
    notes.push(
      'The form also carries XFA (/AcroForm /XFA, ISO 32000-2 §12.7.9). ' +
        'Only the AcroForm fields are listed; the XFA data is not read.',
    );
  }
  if (needAppearances) {
    notes.push(
      '/NeedAppearances is true (ISO 32000-2 §12.7.3 Table 224): a viewer is asked to rebuild ' +
        'the field appearances, so what is shown may differ from the appearance streams in the file.',
    );
  }
  return {
    totalFields: fields.length,
    fields,
    hasXfa,
    needAppearances,
    scope: { formFields: { status: 'read' } },
    ...(notes.length > 0 ? { note: notes.join(' ') } : {}),
  };
}

function notRead(
  outcome: Extract<FormFieldsOutcome, { status: 'failed' }>,
  note: string,
): FormAnalysis {
  return {
    totalFields: null,
    fields: null,
    hasXfa: null,
    needAppearances: null,
    scope: { formFields: outcome },
    note,
  };
}

function isPresent(value: CosObject | undefined): boolean {
  return value !== undefined && value.kind !== 'null';
}

// --------------------------------------------------------------------------- 木

/** `/Fields` から深さ優先で降り、終端フィールドを並べる（001） */
async function walkForm(
  doc: PdfDocument,
  acroForm: CosDict,
  record: MissingRecorder,
): Promise<TerminalField[]> {
  const out: TerminalField[] = [];
  const seen = new Set<string>();
  const fieldsEntry = get(acroForm, 'Fields');
  if (fieldsEntry && record) await record(fieldsEntry);
  const roots = asArray(await resolved(doc, fieldsEntry));
  if (!roots) return out;
  for (const entry of roots.items) {
    if (record) await record(entry);
    await walk(doc, entry, '', out, seen, record);
  }
  return out;
}

async function walk(
  doc: PdfDocument,
  nodeRaw: CosObject,
  prefix: string,
  out: TerminalField[],
  seen: Set<string>,
  record: MissingRecorder,
): Promise<void> {
  const ref = asRef(nodeRaw);
  if (!ref) return; // R-12.7.4.1-1: 直接オブジェクトのフィールドは無い
  const key = refKey(ref);
  if (seen.has(key)) return; // 循環しているデータでも止まる
  seen.add(key);

  const node = asDict(await resolved(doc, nodeRaw).catch(() => null));
  if (!node) return;
  const partial = textOf(await resolved(doc, get(node, 'T')).catch(() => null));
  if (partial === null) return; // R-12.7.4.2-4: Widget であってフィールドではない
  const name = prefix === '' ? partial : `${prefix}.${partial}`;

  const kidsEntry = get(node, 'Kids');
  if (kidsEntry && record) await record(kidsEntry);
  const kids = asArray(await resolved(doc, kidsEntry).catch(() => null));
  const childFields: CosObject[] = [];
  const widgetRefs: CosRef[] = [];
  for (const kid of kids?.items ?? []) {
    if (record) await record(kid);
    const kidRef = asRef(kid);
    if (!kidRef) continue;
    const kidDict = asDict(await resolved(doc, kid).catch(() => null));
    if (!kidDict) continue;
    if (get(kidDict, 'T') !== undefined) childFields.push(kid);
    else widgetRefs.push(kidRef);
  }

  if (childFields.length > 0) {
    for (const child of childFields) await walk(doc, child, name, out, seen, record);
    return;
  }

  // 終端。`/Kids` が無ければフィールド辞書自身が Widget である（R-12.7.4.1-11）
  const refs = widgetRefs.length > 0 ? widgetRefs : [ref];
  const widgets: TerminalField['widgets'] = [];
  for (const widgetRef of refs) {
    const dict = asDict(await resolved(doc, widgetRef).catch(() => null));
    if (!dict) continue;
    widgets.push({ ref: widgetRef, dict, onState: await onStateOf(doc, dict) });
  }
  out.push({ name, dict: node, widgets });
}

/** Widget の「入」状態の名前（`/AP /N` の鍵のうち `Off` でないもの）。R-12.7.5.2.3-3 */
async function onStateOf(doc: PdfDocument, widget: CosDict): Promise<string | null> {
  const ap = asDict(await resolved(doc, get(widget, 'AP')).catch(() => null));
  if (!ap) return null;
  const normal = asDict(await resolved(doc, get(ap, 'N')).catch(() => null));
  if (!normal) return null;
  for (const stateName of normal.entries.keys()) {
    if (stateName !== 'Off') return stateName;
  }
  return null;
}

/** 継承する項目を祖先まで辿って引く（R-12.7.4.1-3〜-5）。循環は辿った参照で止める */
async function inherited(
  doc: PdfDocument,
  field: CosDict,
  key: string,
): Promise<CosObject | undefined> {
  let node: CosDict | null = field;
  const seen = new Set<string>();
  while (node) {
    const own = get(node, key);
    if (isPresent(own)) return (await resolved(doc, own).catch(() => null)) ?? undefined;
    const parent = get(node, 'Parent');
    const parentRef = parent ? asRef(parent) : null;
    if (!parentRef) return undefined;
    const mark = refKey(parentRef);
    if (seen.has(mark)) return undefined;
    seen.add(mark);
    node = asDict(await resolved(doc, parent).catch(() => null));
  }
  return undefined;
}

/** ページの `/Annots` から、Widget の参照 → 1 始まりのページ番号（判断 4。`/P` は任意） */
async function widgetPages(doc: PdfDocument): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const tree = await readPageTree(doc).catch(() => null);
  if (!tree) return out;
  for (const page of tree.pages) {
    const annots = asArray(await resolved(doc, get(page.dict, 'Annots')).catch(() => null));
    for (const entry of annots?.items ?? []) {
      const ref = asRef(entry);
      if (ref && !out.has(refKey(ref))) out.set(refKey(ref), page.index + 1);
    }
  }
  return out;
}

// --------------------------------------------------------------------------- 値

function kindOf(fieldType: string | null, flags: number): FormFieldKind {
  switch (fieldType) {
    case 'Btn':
      if (hasFlag(flags, FF_PUSHBUTTON)) return 'button';
      return hasFlag(flags, FF_RADIO) ? 'radio' : 'checkbox';
    case 'Tx':
      return 'text';
    case 'Ch':
      return hasFlag(flags, FF_COMBO) ? 'dropdown' : 'optionlist';
    case 'Sig':
      return 'signature';
    default:
      return 'unknown';
  }
}

async function describe(
  doc: PdfDocument,
  field: TerminalField,
  pageOf: ReadonlyMap<string, number>,
): Promise<FormFieldEntry> {
  const flags = integerOf((await inherited(doc, field.dict, 'Ff')) ?? null) ?? 0;
  const kind = kindOf(nameOf((await inherited(doc, field.dict, 'FT')) ?? null), flags);
  const entry: FormFieldEntry = { name: field.name, kind };

  // 署名・プッシュボタンは値を置かない（003）
  if (kind !== 'signature' && kind !== 'button' && kind !== 'unknown') {
    entry.value = await normalize(doc, field, kind, await inherited(doc, field.dict, 'V'), false);
    const dv = await inherited(doc, field.dict, 'DV');
    entry.defaultValue = dv === undefined ? null : await normalize(doc, field, kind, dv, true);
    const options = await optionsOf(doc, field, kind);
    if (options !== null) entry.options = options;
  } else {
    entry.defaultValue = null;
  }
  entry.flags = {
    readOnly: hasFlag(flags, FF_READ_ONLY),
    required: hasFlag(flags, FF_REQUIRED),
    noExport: hasFlag(flags, FF_NO_EXPORT),
  };
  entry.alternateName = textOf(await resolved(doc, get(field.dict, 'TU')).catch(() => null));
  entry.widgets = field.widgets.map(
    (w): FormWidgetEntry => ({
      objectNumber: w.ref ? w.ref.objectNumber : null,
      page: w.ref ? (pageOf.get(refKey(w.ref)) ?? null) : null,
      appearanceState: nameOf(get(w.dict, 'AS')),
    }),
  );
  return entry;
}

/** 値を `fill_form` に渡せる形にする（003） */
async function normalize(
  doc: PdfDocument,
  field: TerminalField,
  kind: FormFieldKind,
  value: CosObject | undefined,
  isDefault: boolean,
): Promise<FormFieldValue> {
  switch (kind) {
    case 'text':
      return (await textValue(doc, value)) ?? (isDefault ? null : '');
    case 'checkbox': {
      const state = nameOf(value ?? null);
      // R-12.7.5.2.3: `/V` は名前で、Widget の「入」状態と同じなら入っている
      return state !== null && state !== 'Off' && field.widgets.some((w) => w.onState === state);
    }
    case 'radio': {
      const state = nameOf(value ?? null);
      if (state === null || state === 'Off') return null;
      const exports = await radioExports(doc, field);
      if (exports !== null) {
        const index = field.widgets.findIndex((w) => w.onState === state);
        if (index >= 0 && index < exports.length) return exports[index] as string;
      }
      return state;
    }
    case 'dropdown':
    case 'optionlist':
      return selectedTexts(doc, value);
    default:
      return null;
  }
}

/** テキストの値。テキスト文字列か、テキストストリーム（§12.7.5.3 Table 232 `V`） */
async function textValue(doc: PdfDocument, value: CosObject | undefined): Promise<string | null> {
  if (value === undefined) return null;
  const text = textOf(value);
  if (text !== null) return text;
  const stream = asStream(value);
  if (!stream) return null;
  const { bytes } = await decodedBytes(doc, stream);
  return bytes ? decodeTextString(bytes) : null;
}

async function selectedTexts(doc: PdfDocument, value: CosObject | undefined): Promise<string[]> {
  if (value === undefined) return [];
  const single = textOf(value);
  if (single !== null) return [single];
  const array = asArray(value);
  if (!array) return [];
  const out: string[] = [];
  for (const item of array.items) {
    const text = textOf(await resolved(doc, item).catch(() => null));
    if (text !== null) out.push(text);
  }
  return out;
}

/** 選択肢。選択は `/Opt` の表示名、ラジオは `/Opt` の書き出し値か各 Widget の「入」状態の名前 */
async function optionsOf(
  doc: PdfDocument,
  field: TerminalField,
  kind: FormFieldKind,
): Promise<string[] | null> {
  if (kind === 'radio') {
    const exports = await radioExports(doc, field);
    if (exports !== null) return exports;
    return field.widgets.map((w) => w.onState).filter((s): s is string => s !== null);
  }
  if (kind !== 'dropdown' && kind !== 'optionlist') return null;
  // writer の choiceOptions と同じく、フィールド自身の `/Opt` を読む（Table 234）
  const opt = asArray(await resolved(doc, get(field.dict, 'Opt')).catch(() => null));
  const out: string[] = [];
  for (const item of opt?.items ?? []) {
    const resolvedItem = await resolved(doc, item).catch(() => null);
    const text = textOf(resolvedItem);
    if (text !== null) {
      out.push(text);
      continue;
    }
    const pair = asArray(resolvedItem);
    if (!pair || pair.items.length === 0) continue;
    const first = textOf(await resolved(doc, pair.items[0] as CosObject).catch(() => null)) ?? '';
    const second =
      pair.items.length > 1
        ? textOf(await resolved(doc, pair.items[1] as CosObject).catch(() => null))
        : null;
    out.push(second ?? first);
  }
  return out;
}

/**
 * ラジオの `/Opt`（R-12.7.5.2.4-5 の書き出し値）。無ければ null。
 *
 * 🔴 ボタンのフィールドの `/Opt` は祖先から継ぐ（§12.7.5.2.3 Table 230 の「inheritable」、#130）。
 * 0.45.0 はフィールド自身の辞書だけを読み、親に `/Opt` を置いたラジオで状態の名前を返していた。
 * 選択フィールドの `/Opt`（Table 234）は inheritable と書かれていないので、`optionsOf` は継がない。
 */
async function radioExports(doc: PdfDocument, field: TerminalField): Promise<string[] | null> {
  const opt = asArray((await inherited(doc, field.dict, 'Opt')) ?? null);
  if (!opt) return null;
  const out: string[] = [];
  for (const item of opt.items) out.push(textOf(await resolved(doc, item).catch(() => null)) ?? '');
  return out;
}
