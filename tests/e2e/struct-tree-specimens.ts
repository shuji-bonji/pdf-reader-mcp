/**
 * 構造木（ISO 32000-2 §14.7）の読み方の検体を、オブジェクトの本文から組み立てる
 * （openspec/specs/struct-tree）。
 *
 * どの検体も、catalog は 1、ページツリーの根は 2、構造木の根は 3、ページは 5、
 * 内容ストリームは 7、フォントは 9。構造要素は検体ごとに書く。
 */

type Objects = Record<number, string>;

function build(objects: Objects): Uint8Array {
  const numbers = Object.keys(objects)
    .map(Number)
    .sort((a, b) => a - b);
  const size = (numbers[numbers.length - 1] ?? 0) + 1;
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

/** MCID 0 に `text` を描く 1 ページの文書。構造木の根と構造要素は呼び出し側が書く。 */
function onePage(text: string, root: string, elements: Objects): Uint8Array {
  const body = `/P <</MCID 0>> BDC BT /F1 12 Tf 72 720 Td (${text}) Tj ET EMC`;
  return build({
    1: '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 3 0 R >>',
    2: '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
    3: root,
    5: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 7 0 R /Resources << /Font << /F1 9 0 R >> >> >>',
    7: `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    9: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...elements,
  });
}

const ROOT = '<< /Type /StructTreeRoot /K [4 0 R] >>';

/** `/Pg` を持つ `Sect` の下に、`/Pg` を持たず整数の MCID を持つ `P`。 */
export const PG_ON_ANCESTOR = onePage('Inherited page', ROOT, {
  4: '<< /Type /StructElem /S /Sect /P 3 0 R /Pg 5 0 R /K [10 0 R] >>',
  10: '<< /Type /StructElem /S /P /P 4 0 R /K 0 >>',
});

/** 根の `/K` に、`/S` を持たない辞書（その下に `P`）と、`Document`。 */
export const NO_STRUCTURE_TYPE = onePage(
  'Under no type',
  '<< /Type /StructTreeRoot /K [20 0 R 4 0 R] >>',
  {
    4: '<< /Type /StructElem /S /Document /P 3 0 R /Pg 5 0 R /K 0 >>',
    20: '<< /Type /StructElem /P 3 0 R /K [21 0 R] >>',
    21: '<< /Type /StructElem /S /P /P 20 0 R /Pg 5 0 R /K 0 >>',
  },
);

/** `Div` が 300 段入れ子になり、いちばん下に `P`（要素は 301 個、深さ 0〜300）。 */
export const DEEP_NESTING_ELEMENTS = 301;
export const DEEP_NESTING = (() => {
  const elements: Objects = {};
  const first = 100;
  const last = first + DEEP_NESTING_ELEMENTS - 1;
  for (let n = first; n < last; n++) {
    const parent = n === first ? 3 : n - 1;
    elements[n] = `<< /Type /StructElem /S /Div /P ${parent} 0 R /K [${n + 1} 0 R] >>`;
  }
  elements[last] = `<< /Type /StructElem /S /P /P ${last - 1} 0 R /Pg 5 0 R /K 0 >>`;
  return onePage('Deep', `<< /Type /StructTreeRoot /K [${first} 0 R] >>`, elements);
})();

/** 2 つの `Sect` が、同じ参照の `P` を `/K` に持つ。 */
export const SHARED_ELEMENT = onePage(
  'Shared paragraph',
  '<< /Type /StructTreeRoot /K [4 0 R 6 0 R] >>',
  {
    4: '<< /Type /StructElem /S /Sect /P 3 0 R /K [10 0 R] >>',
    6: '<< /Type /StructElem /S /Sect /P 3 0 R /K [10 0 R] >>',
    10: '<< /Type /StructElem /S /P /P 4 0 R /Pg 5 0 R /K 0 >>',
  },
);

/** `P` の `/K` が、自分の親の `Sect` を指す。 */
export const KIDS_BACK_TO_ANCESTOR = onePage('Loop', ROOT, {
  4: '<< /Type /StructElem /S /Sect /P 3 0 R /K [10 0 R] >>',
  10: '<< /Type /StructElem /S /P /P 4 0 R /Pg 5 0 R /K [0 4 0 R] >>',
});

/** 見出しが 1 つの文書。`heading` の長さが同じなら、ファイルの大きさも同じになる。 */
export function headingDocument(heading: string): Uint8Array {
  return onePage(heading, ROOT, {
    4: '<< /Type /StructElem /S /H1 /P 3 0 R /Pg 5 0 R /K 0 >>',
  });
}
