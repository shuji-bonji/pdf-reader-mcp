/**
 * 注釈辞書の /Rect（ISO 32000-2 §12.5.2 Table 166）と、inspect_annotations の rect を比べる検体（#107）。
 *
 * どの注釈も /AP を持たない。pdfjs は /AP の無い注釈の一部で、表示のための矩形を rect に入れる
 * （Text は 22×22 のアイコン、Line・Ink は線の外接矩形、Popup は大きさ 0 なら null）。
 *
 * 1 ページ目（すべて間接オブジェクト）:
 *   10 Text    /Rect [50 300 70 320]
 *   11 Square  /Rect [200 400 100 300]（右上・左下の順）
 *   12 Square  /Rect なし
 *   13 Line    /Rect [100 100 300 300]、/L [120 120 280 280]
 *   14 Ink     /Rect [10 10 90 90]、/InkList [[20 20 40 60 80 30]]
 *   15 FreeText /Rect [300 500 450 550]
 *   16 Square  /Rect [1 2 3]（数が 3 つ）
 * 2 ページ目: /Annots の中に直接書いた Square（/Rect [400 50 350 20]）と、間接の Text（/Rect [60 60 80 80]）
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

export function annotationRectSpecimen(): Uint8Array {
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    3: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Annots [10 0 R 11 0 R 12 0 R 13 0 R 14 0 R 15 0 R 16 0 R] >>',
    4: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Annots [<< /Type /Annot /Subtype /Square /Rect [400 50 350 20] >> 17 0 R] >>',
    5: CONTENT,
    10: '<< /Type /Annot /Subtype /Text /Rect [50 300 70 320] /Contents (note) >>',
    11: '<< /Type /Annot /Subtype /Square /Rect [200 400 100 300] >>',
    12: '<< /Type /Annot /Subtype /Square >>',
    13: '<< /Type /Annot /Subtype /Line /Rect [100 100 300 300] /L [120 120 280 280] >>',
    14: '<< /Type /Annot /Subtype /Ink /Rect [10 10 90 90] /InkList [[20 20 40 60 80 30]] >>',
    15: '<< /Type /Annot /Subtype /FreeText /Rect [300 500 450 550] /DA (/Helv 12 Tf 0 g) /Contents (free) >>',
    16: '<< /Type /Annot /Subtype /Square /Rect [1 2 3] >>',
    17: '<< /Type /Annot /Subtype /Text /Rect [60 60 80 80] >>',
  });
}
