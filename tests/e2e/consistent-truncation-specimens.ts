/**
 * 応答の上限で切れるタグ付き文書と注釈の多い文書を、オブジェクトの本文から組み立てる（#85）。
 *
 * - `taggedPdf`: ページごとに段落（P）と表（Table > TR > TD）を持つタグ付き文書。
 *   構造木は Document の下にページの順で要素を並べ、各要素は自分のページの印付き内容（MCID）を指す
 * - `annotatedPdf`: ページごとにリンク注釈を並べた文書
 */

type Objects = Map<number, string>;

function build(objects: Objects): Uint8Array {
  const numbers = [...objects.keys()].sort((a, b) => a - b);
  const size = numbers[numbers.length - 1] + 1;
  let out = '%PDF-1.7\n';
  const offsets = new Map<number, number>();
  for (const n of numbers) {
    offsets.set(n, out.length);
    out += `${n} 0 obj\n${objects.get(n)}\nendobj\n`;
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

const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
const FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
const SENTENCE = 'The quick brown fox jumps over the lazy dog';

/**
 * 番号の割り当て: 1 catalog、2 ページツリー、3 構造木の根、4 Document、5 フォント、6 親ツリー。
 * 7 以降に、ページごとに「ページ・内容・構造要素」を順に置く。
 */
export function taggedPdf(options: {
  pages: number;
  /** 各ページの段落の数。関数なら、ページの番号（0 から）ごとの数 */
  paragraphsPerPage: number | ((page: number) => number);
  tableRowsPerPage: number;
  /** 各ページの表の数。既定は 1 */
  tablesPerPage?: number | ((page: number) => number);
  /** 各ページの先頭に置く見出し（H2）の数。既定は 0 */
  headingsPerPage?: number | ((page: number) => number);
  /** 真なら、各ページに画像を 1 つ（Artifact として）描く。画像は全ページで同じオブジェクト */
  image?: boolean;
}): Uint8Array {
  const { pages, tableRowsPerPage, image = false } = options;
  const per = (
    v: number | ((page: number) => number) | undefined,
    page: number,
    fallback: number,
  ) => (v === undefined ? fallback : typeof v === 'number' ? v : v(page));
  const objects: Objects = new Map();
  let next = 7;
  const pageRefs: number[] = [];
  const documentKids: number[] = [];
  const parentTree: string[] = [];

  for (let p = 0; p < pages; p++) {
    const pageNum = next++;
    const contentNum = next++;
    pageRefs.push(pageNum);
    const ops: string[] = [];
    const byMcid: number[] = [];
    let mcid = 0;
    let y = 820;
    const mark = (tag: string, text: string, owner: number) => {
      ops.push(`/${tag} << /MCID ${mcid} >> BDC BT /F1 8 Tf 20 ${y} Td (${text}) Tj ET EMC`);
      byMcid[mcid] = owner;
      y -= 10;
      return mcid++;
    };

    for (let i = 0; i < per(options.headingsPerPage, p, 0); i++) {
      const elem = next++;
      const k = mark('H2', `p${p + 1} heading ${i + 1}`, elem);
      objects.set(elem, `<< /Type /StructElem /S /H2 /P 4 0 R /Pg ${pageNum} 0 R /K ${k} >>`);
      documentKids.push(elem);
    }

    for (let i = 0; i < per(options.paragraphsPerPage, p, 0); i++) {
      const elem = next++;
      const k = mark('P', `p${p + 1} para ${i + 1} ${SENTENCE}`, elem);
      objects.set(elem, `<< /Type /StructElem /S /P /P 4 0 R /Pg ${pageNum} 0 R /K ${k} >>`);
      documentKids.push(elem);
    }

    for (let t = 0; tableRowsPerPage > 0 && t < per(options.tablesPerPage, p, 1); t++) {
      const table = next++;
      const rows: number[] = [];
      for (let r = 0; r < tableRowsPerPage; r++) {
        const tr = next++;
        const cells: number[] = [];
        for (let c = 0; c < 3; c++) {
          const td = next++;
          const k = mark('TD', `p${p + 1} t${t + 1} r${r + 1} c${c + 1} ${SENTENCE}`, td);
          objects.set(td, `<< /Type /StructElem /S /TD /P ${tr} 0 R /Pg ${pageNum} 0 R /K ${k} >>`);
          cells.push(td);
        }
        objects.set(
          tr,
          `<< /Type /StructElem /S /TR /P ${table} 0 R /K [${cells.map((n) => `${n} 0 R`).join(' ')}] >>`,
        );
        rows.push(tr);
      }
      objects.set(
        table,
        `<< /Type /StructElem /S /Table /P 4 0 R /K [${rows.map((n) => `${n} 0 R`).join(' ')}] >>`,
      );
      documentKids.push(table);
    }

    if (image) ops.push('/Artifact BMC q 40 0 0 40 500 40 cm /Im1 Do Q EMC');
    const xobject = image ? ' /XObject << /Im1 IMAGE 0 R >>' : '';
    objects.set(
      pageNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentNum} 0 R /StructParents ${p} /Resources << /Font << /F1 5 0 R >>${xobject} >> >>`,
    );
    objects.set(contentNum, stream(ops.join('\n')));
    parentTree.push(`${p} [${byMcid.map((n) => `${n} 0 R`).join(' ')}]`);
  }

  objects.set(
    1,
    '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 3 0 R /Lang (en) >>',
  );
  objects.set(
    2,
    `<< /Type /Pages /Kids [${pageRefs.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages} >>`,
  );
  objects.set(
    3,
    `<< /Type /StructTreeRoot /K 4 0 R /ParentTree 6 0 R /ParentTreeNextKey ${pages} >>`,
  );
  objects.set(
    4,
    `<< /Type /StructElem /S /Document /P 3 0 R /K [${documentKids.map((n) => `${n} 0 R`).join(' ')}] >>`,
  );
  objects.set(5, FONT);
  objects.set(6, `<< /Nums [${parentTree.join(' ')}] >>`);
  if (image) {
    const imageNum = next++;
    for (const n of pageRefs) {
      objects.set(n, (objects.get(n) ?? '').replace('IMAGE 0 R', `${imageNum} 0 R`));
    }
    objects.set(imageNum, noiseImage(40));
  }
  return build(objects);
}

/**
 * 圧縮の効かない（乱数の）グレーの画像。PNG にしても小さくならないので、`read_images` の応答が
 * 上限を超える。バイト列は ASCIIHexDecode で書く（本文を文字列で組むため）。
 */
function noiseImage(side: number): string {
  let seed = 1;
  let hex = '';
  for (let i = 0; i < side * side; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    hex += ((seed >> 16) & 0xff).toString(16).padStart(2, '0');
  }
  hex += '>';
  return `<< /Type /XObject /Subtype /Image /Width ${side} /Height ${side} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${hex.length} >>\nstream\n${hex}\nendstream`;
}

/** 番号の割り当て: 1 catalog、2 ページツリー、3 フォント。4 以降にページ・内容・注釈。 */
export function annotatedPdf(options: { pages: number; linksPerPage: number }): Uint8Array {
  const { pages, linksPerPage } = options;
  const objects: Objects = new Map();
  let next = 4;
  const pageRefs: number[] = [];
  for (let p = 0; p < pages; p++) {
    const pageNum = next++;
    const contentNum = next++;
    pageRefs.push(pageNum);
    const annots: number[] = [];
    for (let i = 0; i < linksPerPage; i++) {
      const a = next++;
      const y = 800 - i * 12;
      objects.set(
        a,
        `<< /Type /Annot /Subtype /Link /Rect [20 ${y} 300 ${y + 10}] /Border [0 0 0] /A << /S /URI /URI (https://example.com/page-${p + 1}/link-${i + 1}) >> >>`,
      );
      annots.push(a);
    }
    objects.set(
      pageNum,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentNum} 0 R /Resources << /Font << /F1 3 0 R >> >> /Annots [${annots.map((n) => `${n} 0 R`).join(' ')}] >>`,
    );
    objects.set(contentNum, stream(`BT /F1 10 Tf 20 820 Td (page ${p + 1} links) Tj ET`));
  }
  objects.set(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objects.set(
    2,
    `<< /Type /Pages /Kids [${pageRefs.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages} >>`,
  );
  objects.set(3, FONT);
  return build(objects);
}
