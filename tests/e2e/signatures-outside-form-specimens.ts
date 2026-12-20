/**
 * フォームの木（/AcroForm /Fields）の外にある署名のウィジェットの検体（#122・SPEC-READER-INSPECT-SIGNATURES-002・003）。
 *
 * - noAcroForm: catalog に /AcroForm が無く、1 ページ目の /Annots に /V を持つ /FT /Sig のウィジェットがある
 * - partlyOutside: /AcroForm /Fields に署名フィールドが 1 つ（1 ページ目）。2 ページ目の /Annots に、
 *   /Fields から届かない /FT /Sig のウィジェットがもう 1 つある（/FT は /Parent から継承する）
 * - allInside: 署名フィールドがすべて /Fields から届く
 *
 * 署名辞書の /Contents は中身の無い 16 進文字列。暗号の検証はしないので、構造だけを持てばよい。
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

const CONTENT = '<< /Length 5 >>\nstream\nBT ET\nendstream';
const SIG = (name: string) =>
  `<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /Name (${name}) /M (D:20261220000000Z) /ByteRange [0 0 0 0] /Contents <00> >>`;
const PAGE = (annots: string) =>
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Annots [${annots}] >>`;

export function noAcroFormSpecimen(): Uint8Array {
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: PAGE('10 0 R'),
    5: CONTENT,
    10: '<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature1) /Rect [0 0 0 0] /F 132 /P 3 0 R /V 11 0 R >>',
    11: SIG('Alice'),
  });
}

export function partlyOutsideSpecimen(): Uint8Array {
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R] /SigFlags 3 >> >>',
    2: '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    3: PAGE('10 0 R'),
    4: PAGE('20 0 R'),
    5: CONTENT,
    10: '<< /Type /Annot /Subtype /Widget /FT /Sig /T (Inside) /Rect [0 0 0 0] /P 3 0 R /V 11 0 R >>',
    11: SIG('Alice'),
    20: '<< /Type /Annot /Subtype /Widget /Parent 21 0 R /Rect [0 0 0 0] /P 4 0 R >>',
    21: '<< /FT /Sig /T (Outside) /Kids [20 0 R] /V 22 0 R >>',
    22: SIG('Bob'),
  });
}

export function allInsideSpecimen(): Uint8Array {
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R] /SigFlags 3 >> >>',
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: PAGE('20 0 R'),
    5: CONTENT,
    10: '<< /FT /Sig /T (Field) /Kids [20 0 R] /V 11 0 R >>',
    11: SIG('Alice'),
    20: '<< /Type /Annot /Subtype /Widget /Parent 10 0 R /Rect [0 0 0 0] /P 3 0 R >>',
  });
}
