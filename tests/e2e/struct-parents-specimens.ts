/**
 * 親ツリー（ISO 32000-2 §14.7.5.4）の検体を、オブジェクトの本文から組み立てる。
 *
 * 検体は「番号 → 本文」の表で書く。相互参照表は組み立てのときに計算する。
 * どの検体も、catalog は 1、ページツリーの根は 2、構造木の根は 3、構造要素は 4。
 */

type Objects = Record<number, string>;

function build(objects: Objects): Uint8Array {
  const numbers = Object.keys(objects)
    .map(Number)
    .sort((a, b) => a - b);
  const size = numbers[numbers.length - 1] + 1;
  let out = '%PDF-1.7\n';
  const offsets = new Map<number, number>();
  for (const n of numbers) {
    offsets.set(n, out.length);
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let n = 1; n < size; n++) {
    const at = offsets.get(n);
    out +=
      at === undefined ? '0000000000 65535 f \n' : `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

const CATALOG =
  '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 3 0 R >>';
const stream = (dict: string, body = '') =>
  `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
const CONTENT = stream('', 'BT ET');
const ELEMENT = '<< /Type /StructElem /S /Document /P 3 0 R /K 0 /Pg 5 0 R >>';

/** 2 ページ（鍵 0・1）と注釈 1 つ（鍵 2）。ページは 5 と 6、注釈は 8、内容は 7。 */
function twoPagesOneAnnotation(root: string, extra: Objects = {}): Uint8Array {
  return build({
    1: CATALOG,
    2: '<< /Type /Pages /Kids [5 0 R 6 0 R] /Count 2 >>',
    3: root,
    4: ELEMENT,
    5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 /Annots [8 0 R] >>',
    6: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 1 >>',
    7: CONTENT,
    8: '<< /Type /Annot /Subtype /Link /Rect [10 10 50 50] /StructParent 2 >>',
    ...extra,
  });
}

/** 親ツリーが /Kids に 2 つの葉を持ち、5 項目（鍵 0〜4）、/ParentTreeNextKey は 5。 */
export const KIDS_TREE = twoPagesOneAnnotation(
  '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R /ParentTreeNextKey 5 >>',
  {
    10: '<< /Kids [11 0 R 12 0 R] >>',
    11: '<< /Limits [0 2] /Nums [0 [4 0 R] 1 [4 0 R] 2 4 0 R] >>',
    12: '<< /Limits [3 4] /Nums [3 4 0 R 4 4 0 R] >>',
  },
);

/** 同じ文書で、親ツリーが根の /Nums の 1 項目（鍵 7）だけ。/ParentTreeNextKey は無い。 */
export const SINGLE_ENTRY_TREE = twoPagesOneAnnotation(
  '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R >>',
  { 10: '<< /Nums [7 4 0 R] >>' },
);

/** 構造木の根に /ParentTree が無い。ページは 1 つ（鍵 0）。 */
export const NO_PARENT_TREE = build({
  1: CATALOG,
  2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
  3: '<< /Type /StructTreeRoot /K 4 0 R >>',
  4: ELEMENT,
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 >>',
  7: CONTENT,
});

/**
 * ページのリソースに、/StructParents を持つフォーム XObject（8。鍵 1）。そのフォームのリソースに、
 * /StructParent を持つ画像 XObject（9。鍵 2）。
 */
export const NESTED_XOBJECTS = build({
  1: CATALOG,
  2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
  3: '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R /ParentTreeNextKey 3 >>',
  4: ELEMENT,
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 /Resources << /XObject << /Fm1 8 0 R >> >> >>',
  7: stream('', '/Fm1 Do'),
  8: stream(
    '/Type /XObject /Subtype /Form /BBox [0 0 10 10] /StructParents 1 /Resources << /XObject << /Im1 9 0 R >> >>',
    '/Im1 Do',
  ),
  9: stream(
    '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /StructParent 2',
    'A',
  ),
  10: '<< /Nums [0 [4 0 R] 1 [4 0 R] 2 4 0 R] >>',
});

/** 2 つの注釈（8 と 9）が同じ鍵 3 を持つ。 */
export const SHARED_KEY = build({
  1: CATALOG,
  2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
  3: '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R /ParentTreeNextKey 4 >>',
  4: ELEMENT,
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 /Annots [8 0 R 9 0 R] >>',
  7: CONTENT,
  8: '<< /Type /Annot /Subtype /Link /Rect [10 10 50 50] /StructParent 3 >>',
  9: '<< /Type /Annot /Subtype /Link /Rect [60 10 90 50] /StructParent 3 >>',
  10: '<< /Nums [0 [4 0 R] 3 4 0 R] >>',
});

/** /StructParent を持つ注釈辞書が 2 つ（8 と 9）。ページの /Annots に載っているのは 8 だけ。 */
export const ANNOTATION_NOT_ON_A_PAGE = build({
  1: CATALOG,
  2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
  3: '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R /ParentTreeNextKey 3 >>',
  4: ELEMENT,
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 /Annots [8 0 R] >>',
  7: CONTENT,
  8: '<< /Type /Annot /Subtype /Link /Rect [10 10 50 50] /StructParent 1 >>',
  9: '<< /Type /Annot /Subtype /Link /Rect [60 10 90 50] /StructParent 2 >>',
  10: '<< /Nums [0 [4 0 R] 1 4 0 R 2 4 0 R] >>',
});

/** 構造木の根の無い文書。 */
export const UNTAGGED = build({
  1: '<< /Type /Catalog /Pages 2 0 R >>',
  2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R >>',
  7: CONTENT,
});

/**
 * 2 ページ（鍵 0・1）と注釈 1 つ（20 番、鍵 2）。注釈をファイルの最後に置き、相互参照表の
 * 前で切った検体を作る（SPEC-READER-INSPECT-STRUCT-PARENTS-007・008）。
 */
const ANNOTATION_LAST = build({
  1: CATALOG,
  2: '<< /Type /Pages /Kids [5 0 R 6 0 R] /Count 2 >>',
  3: '<< /Type /StructTreeRoot /K 4 0 R /ParentTree 10 0 R /ParentTreeNextKey 3 >>',
  4: ELEMENT,
  5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 0 /Annots [20 0 R] >>',
  6: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 7 0 R /StructParents 1 >>',
  7: CONTENT,
  10: '<< /Nums [0 [4 0 R] 1 [4 0 R] 2 4 0 R] >>',
  20: '<< /Type /Annot /Subtype /Link /Rect [10 10 50 50] /StructParent 2 >>',
});

/** `marker` の前で切る。相互参照表・トレーラー・`startxref` は残らない。 */
function cutBefore(bytes: Uint8Array, marker: string): Uint8Array {
  const at = new TextDecoder('latin1').decode(bytes).indexOf(marker);
  if (at < 0) throw new Error(`marker not found: ${marker}`);
  return bytes.subarray(0, at);
}

/** 注釈（20 番）の前で切った検体。ページの /Annots が指す 20 番がファイルに無い。 */
export const CUT_BEFORE_ANNOTATION = cutBefore(ANNOTATION_LAST, '20 0 obj');

/** 注釈の後ろ（相互参照表の前）で切った検体。辿る先はすべてファイルにある。 */
export const CUT_AFTER_ANNOTATION = cutBefore(ANNOTATION_LAST, 'xref\n');
