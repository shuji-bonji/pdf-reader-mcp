/**
 * 行の最後の項目に文字がある検体を、内容ストリームの本文から組み立てる（#136）。
 *
 * pdf.js の getTextContent() は、行が変わるときに書きかけの文字列があれば、その項目に
 * `hasEOL: true` を付けて返す（文字は項目に残る）。`T*` や `Td` で行を変える内容が
 * 1 つの `BT` … `ET`、または 1 つの marked-content の中に続くと、この形になる。
 */
type Objects = Record<number, string>;

function build(objects: Objects, root: number): Uint8Array {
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
    out += `${String(offsets.get(n) ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${size} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

export interface LineEndElem {
  /** 構造型（/S）。`P`・`Table`・`TR`・`TD` など */
  role: string;
  /** 親の構造要素の名前。無ければ構造木の根の子 */
  parent?: string;
  actualText?: string;
}

export interface LineEndSpecimen {
  /** ページの内容ストリームの本文。フォントは `/F1`（Helvetica） */
  content: string;
  /** 構造要素（名前 → 定義）。無ければタグの無い文書にする */
  elems?: Record<string, LineEndElem>;
  /** MCID の順に、その内容を持つ構造要素の名前 */
  mcids?: string[];
}

export function lineEndSpecimen(spec: LineEndSpecimen): Uint8Array {
  const objects: Objects = {};
  const names = Object.keys(spec.elems ?? {});
  const tagged = names.length > 0;
  const [catalog, pages, page, content, font, root, parentTree] = [1, 2, 3, 4, 5, 6, 7];
  const elemObj = new Map(names.map((name, i) => [name, 8 + i]));
  const ref = (name: string): string => `${elemObj.get(name)} 0 R`;

  objects[catalog] = tagged
    ? `<< /Type /Catalog /Pages ${pages} 0 R /StructTreeRoot ${root} 0 R /MarkInfo << /Marked true >> >>`
    : `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objects[pages] = `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`;
  objects[page] =
    `<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R` +
    ` /Resources << /Font << /F1 ${font} 0 R >> >>${tagged ? ' /StructParents 0' : ''} >>`;
  objects[content] = `<< /Length ${spec.content.length} >>\nstream\n${spec.content}\nendstream`;
  objects[font] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';

  if (tagged && spec.elems) {
    const kids = new Map<string, string[]>(names.map((name) => [name, []]));
    const rootKids: string[] = [];
    for (const [name, elem] of Object.entries(spec.elems)) {
      if (elem.parent) kids.get(elem.parent)?.push(ref(name));
      else rootKids.push(ref(name));
    }
    (spec.mcids ?? []).forEach((name, mcid) => {
      kids.get(name)?.push(`<< /Type /MCR /Pg ${page} 0 R /MCID ${mcid} >>`);
    });
    for (const [name, elem] of Object.entries(spec.elems)) {
      const actualText = elem.actualText === undefined ? '' : ` /ActualText (${elem.actualText})`;
      objects[elemObj.get(name) as number] =
        `<< /Type /StructElem /S /${elem.role} /P ${elem.parent ? ref(elem.parent) : `${root} 0 R`}` +
        `${actualText} /K [${(kids.get(name) ?? []).join(' ')}] >>`;
    }
    objects[parentTree] = `<< /Nums [0 [${(spec.mcids ?? []).map(ref).join(' ')}]] >>`;
    objects[root] =
      `<< /Type /StructTreeRoot /K [${rootKids.join(' ')}] /ParentTree ${parentTree} 0 R >>`;
  }

  return build(objects, catalog);
}

/** Issue #136 の再現用の文書。タグも /ActualText も無く、4 行を 1 つの BT … ET で描く */
export const FOUR_LINES = `BT
/F1 12 Tf
14 TL
72 720 Td
(Alpha line one) Tj
T*
(Bravo line two) Tj
T*
(Charlie) Tj
( and Delta on line three) Tj
T*
(Echo line four) Tj
ET`;
