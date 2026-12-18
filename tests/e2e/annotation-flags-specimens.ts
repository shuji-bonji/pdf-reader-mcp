/**
 * 注釈フラグ（注釈辞書の F。ISO 32000-2 §12.5.3 Table 167）の検体を、オブジェクトの本文から組み立てる。
 *
 * 1 ページ目: Circle（F 36 = Print + NoView）、Popup（F 28）、Text（F 無し）、Square（F 4100 = Print + ビット 13）
 * 2 ページ目: Line（F 6 = Hidden + Print）
 *
 * 0.37.0 までの inspect_annotations は、NoView が立った Circle を返さなかった（#95）。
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

export function annotationFlagsSpecimen(): Uint8Array {
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    3: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Annots [10 0 R 11 0 R 12 0 R 13 0 R] >>',
    4: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Annots [14 0 R] >>',
    5: CONTENT,
    10: '<< /Type /Annot /Subtype /Circle /Rect [100 100 200 200] /F 36 /Popup 11 0 R /Contents (circle) >>',
    11: '<< /Type /Annot /Subtype /Popup /Rect [200 200 300 300] /F 28 /Parent 10 0 R >>',
    12: '<< /Type /Annot /Subtype /Text /Rect [50 700 70 720] /Contents (note) >>',
    13: '<< /Type /Annot /Subtype /Square /Rect [300 300 400 400] /F 4100 >>',
    14: '<< /Type /Annot /Subtype /Line /Rect [100 100 300 300] /L [100 100 300 300] /F 6 >>',
  });
}
