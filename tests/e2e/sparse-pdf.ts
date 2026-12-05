/**
 * 大きな PDF を、ディスクをほとんど使わずに組み立てる（穴の空いたファイル）。
 *
 * 1 番のオブジェクトは、どこからも参照されない `padding` バイトのストリームで、
 * 中身は書かない（読むと 0 が返る）。ほかに 1 ページの文書の目録・ページの木・
 * ページ・内容のストリームを持ち、相互参照表は手で組む。
 *
 * `tagged` を真にすると、段落 1 つの構造木を持つタグ付きの文書にする（ISO 32000-2 §14.7・
 * §14.8。`extract_tables`・`extract_structured_text` が構造木を読む）。
 *
 * `brokenStartxref` を真にすると、`startxref` が相互参照表ではない位置（ファイルの
 * 先頭）を指す。処理系は相互参照表を組み直すために、ファイル全体を走査する
 * （ISO 32000-2 Annex C.4）。
 */
import { closeSync, openSync, writeSync } from 'node:fs';

export const SPARSE_TEXT = 'Hello sparse document';

export function writeSparsePdf(
  path: string,
  padding: number,
  options: { brokenStartxref?: boolean; tagged?: boolean } = {},
): number {
  const fd = openSync(path, 'w');
  try {
    let position = 0;
    const write = (text: string) => {
      const bytes = Buffer.from(text, 'latin1');
      writeSync(fd, bytes, 0, bytes.length, position);
      position += bytes.length;
    };
    const offsets: number[] = [];
    write('%PDF-1.7\n');
    offsets[1] = position;
    write(`1 0 obj\n<< /Length ${padding} >>\nstream\n`);
    position += padding; // 書かずに進める（穴）
    write('\nendstream\nendobj\n');
    const tagged = options.tagged === true;
    const text = `BT /F1 12 Tf 72 720 Td (${SPARSE_TEXT}) Tj ET`;
    const content = tagged ? `/P << /MCID 0 >> BDC ${text} EMC` : text;
    const objects: Record<number, string> = {
      2: tagged
        ? '<< /Type /Catalog /Pages 3 0 R /MarkInfo << /Marked true >> /StructTreeRoot 6 0 R >>'
        : '<< /Type /Catalog /Pages 3 0 R >>',
      3: '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
      4:
        '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Contents 5 0 R ' +
        (tagged ? '/StructParents 0 ' : '') +
        '/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>',
      5: `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    };
    if (tagged) {
      objects[6] = '<< /Type /StructTreeRoot /K 7 0 R /ParentTree 8 0 R >>';
      objects[7] = '<< /Type /StructElem /S /P /P 6 0 R /Pg 4 0 R /K 0 >>';
      objects[8] = '<< /Nums [0 [7 0 R]] >>';
    }
    const count = tagged ? 8 : 5;
    for (let n = 2; n <= count; n++) {
      offsets[n] = position;
      write(`${n} 0 obj\n${objects[n]}\nendobj\n`);
    }
    const xref = position;
    write(`xref\n0 ${count + 1}\n0000000000 65535 f \n`);
    for (let n = 1; n <= count; n++) write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
    write(
      `trailer\n<< /Size ${count + 1} /Root 2 0 R >>\nstartxref\n${options.brokenStartxref ? 0 : xref}\n%%EOF\n`,
    );
    return position;
  } finally {
    closeSync(fd);
  }
}
