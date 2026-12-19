/**
 * 構造要素の /ActualText（ISO 32000-2 §14.9.4）と親ツリー（§14.7.5.4）の検体を、オブジェクトの本文から組み立てる。
 *
 * 各ページの内容は `/P <</MCID n>> BDC BT /F1 12 Tf 72 y Td (text) Tj ET EMC` を並べたもの。
 * 構造要素の /K は、子の構造要素と MCR（/Pg と /MCID）を持つ。親ツリーは、ページの /StructParents
 * （既定はページの番号 - 1）を鍵に、MCID を添え字とする構造要素の参照の配列を持つ。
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
    const at = offsets.get(n);
    out +=
      at === undefined ? '0000000000 65535 f \n' : `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${size} /Root ${root} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

export interface SpecimenItem {
  text: string;
  /** この内容を持つ構造要素の名前 */
  elem: string;
}

export interface SpecimenPage {
  items: SpecimenItem[];
  /** ページの /StructParents。既定はページの番号 - 1、null なら書かない */
  structParents?: number | null;
  /** ページから Do で描くフォーム XObject の中の内容（MCID は 0 から） */
  form?: { items: SpecimenItem[]; structParents: number | null };
}

export interface SpecimenElem {
  /** 親の構造要素の名前。無ければ構造木の根の子 */
  parent?: string;
  actualText?: string;
  /** /P を書かない（PARENT_CHAIN_BROKEN の検体） */
  noP?: boolean;
}

export interface Specimen {
  pages: SpecimenPage[];
  elems: Record<string, SpecimenElem>;
  /** 親ツリーを上書きする（鍵 → MCID 順の構造要素の名前）。null なら /ParentTree を書かない */
  parentTree?: Record<number, string[]> | null;
  /** 構造木の根を書かない（タグの無い文書） */
  untagged?: boolean;
}

function literal(text: string): string {
  return `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;
}

function contentOf(items: SpecimenItem[], formName?: string): string {
  let y = 700;
  const parts = items.map((item, mcid) => {
    const line = `/P <</MCID ${mcid}>> BDC BT /F1 12 Tf 72 ${y} Td ${literal(item.text)} Tj ET EMC`;
    y -= 20;
    return line;
  });
  if (formName) parts.push(`/${formName} Do`);
  const body = parts.join('\n');
  return `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
}

export function actualTextSpecimen(spec: Specimen): Uint8Array {
  const objects: Objects = {};
  let next = 1;
  const alloc = () => next++;

  const catalog = alloc();
  const pagesNode = alloc();
  const font = alloc();
  const root = spec.untagged ? 0 : alloc();
  const parentTreeObj = spec.untagged || spec.parentTree === null ? 0 : alloc();

  const pageObjs = spec.pages.map(() => ({ page: alloc(), content: alloc(), form: 0 }));
  spec.pages.forEach((p, i) => {
    if (p.form) pageObjs[i].form = alloc();
  });
  const elemObj = new Map<string, number>();
  for (const name of Object.keys(spec.elems)) elemObj.set(name, alloc());

  objects[font] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[pagesNode] =
    `<< /Type /Pages /Kids [${pageObjs.map((p) => `${p.page} 0 R`).join(' ')}] /Count ${spec.pages.length} >>`;
  objects[catalog] = spec.untagged
    ? `<< /Type /Catalog /Pages ${pagesNode} 0 R >>`
    : `<< /Type /Catalog /Pages ${pagesNode} 0 R /StructTreeRoot ${root} 0 R /MarkInfo << /Marked true >> >>`;

  /** 構造要素 → /K に入れるもの */
  const kids = new Map<string, string[]>();
  for (const name of Object.keys(spec.elems)) kids.set(name, []);
  const rootKids: string[] = [];
  for (const [name, elem] of Object.entries(spec.elems)) {
    if (elem.parent) kids.get(elem.parent)?.push(`${elemObj.get(name)} 0 R`);
    else rootKids.push(`${elemObj.get(name)} 0 R`);
  }

  const parentArrays = new Map<number, string[]>();
  spec.pages.forEach((p, i) => {
    const { page, content, form } = pageObjs[i];
    const sp = p.structParents === undefined ? i : p.structParents;
    const resources = form
      ? `<< /Font << /F1 ${font} 0 R >> /XObject << /Fm0 ${form} 0 R >> >>`
      : `<< /Font << /F1 ${font} 0 R >> >>`;
    objects[page] =
      `<< /Type /Page /Parent ${pagesNode} 0 R /MediaBox [0 0 612 792] /Resources ${resources} /Contents ${content} 0 R` +
      `${sp === null ? '' : ` /StructParents ${sp}`} >>`;
    objects[content] = contentOf(p.items, form ? 'Fm0' : undefined);
    p.items.forEach((item, mcid) => {
      kids.get(item.elem)?.push(`<< /Type /MCR /Pg ${page} 0 R /MCID ${mcid} >>`);
    });
    if (sp !== null)
      parentArrays.set(
        sp,
        p.items.map((item) => item.elem),
      );
    if (p.form && form) {
      const body = contentOf(p.form.items).replace(/^<< \/Length \d+ >>/, '');
      const streamBody = body.slice(body.indexOf('stream\n') + 7, body.lastIndexOf('\nendstream'));
      const fsp = p.form.structParents;
      objects[form] =
        `<< /Type /XObject /Subtype /Form /BBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >>` +
        `${fsp === null ? '' : ` /StructParents ${fsp}`} /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`;
      p.form.items.forEach((item, mcid) => {
        kids.get(item.elem)?.push(`<< /Type /MCR /Pg ${page} 0 R /MCID ${mcid} >>`);
      });
      if (fsp !== null)
        parentArrays.set(
          fsp,
          p.form.items.map((item) => item.elem),
        );
    }
  });

  if (!spec.untagged) {
    for (const [name, elem] of Object.entries(spec.elems)) {
      const parent = elem.parent ? `${elemObj.get(elem.parent)} 0 R` : `${root} 0 R`;
      objects[elemObj.get(name) as number] =
        `<< /Type /StructElem /S /P${elem.noP ? '' : ` /P ${parent}`}` +
        `${elem.actualText === undefined ? '' : ` /ActualText ${literal(elem.actualText)}`}` +
        ` /K [${(kids.get(name) ?? []).join(' ')}] >>`;
    }
    const tree = spec.parentTree ?? Object.fromEntries(parentArrays);
    const nums = Object.keys(tree)
      .map(Number)
      .sort((a, b) => a - b)
      .map((key) => `${key} [${tree[key].map((e) => `${elemObj.get(e)} 0 R`).join(' ')}]`)
      .join(' ');
    if (parentTreeObj) objects[parentTreeObj] = `<< /Nums [${nums}] >>`;
    objects[root] =
      `<< /Type /StructTreeRoot /K [${rootKids.join(' ')}]` +
      `${parentTreeObj ? ` /ParentTree ${parentTreeObj} 0 R` : ''} >>`;
  }

  return build(objects, catalog);
}
