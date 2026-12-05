/**
 * 名前付きの行き先（ISO 32000-2 §12.3.2.4）を持つ検体を、その場で組み立てる（#68）。
 *
 * `named`（5 ページ）のしおり:
 *   1. (chap1)            文字列 → /Names /Dests の名前木（中間節点 + 葉 2 枚）→ 2 ページ
 *   2. /Chap2             名前   → 目録の /Dests 辞書（値は /D を持つ辞書）→ 3 ページ
 *   3. GoTo /D (missing)  文字列 → どこにも無い
 *   4. (notapage)         文字列 → 名前木にあるが、値の先頭がページではない
 *   5. (\103hap5)         8 進のエスケープ付きの文字列 → 名前木のキーは 16 進文字列 <4368617035>（"Chap5"）→ 5 ページ
 *   /OpenAction           GoTo /D (chap1) → 2 ページ
 *
 * `noDests`: しおり 1 項目（(chap1)）で、/Dests がどこにも無い。
 * `brokenTree`: しおり 1 項目（(chap1)）で、/Names /Dests が存在しないオブジェクトを指す。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  type PDFObject,
  type PDFRef,
  PDFString,
  StandardFonts,
} from 'pdf-lib';

export interface NamedDestinationSpecimens {
  named: string;
  noDests: string;
  brokenTree: string;
}

async function base(pages: number) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const refs: PDFRef[] = [];
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Page ${i}`, { x: 50, y: 780, size: 16, font });
    refs.push(page.ref);
  }
  return { doc, refs };
}

function outlines(
  doc: PDFDocument,
  entries: Array<{ title: string; target: Record<string, PDFObject | unknown> }>,
) {
  const context = doc.context;
  const root = context.nextRef();
  const refs = entries.map(() => context.nextRef());
  entries.forEach((e, i) => {
    context.assign(
      refs[i],
      context.obj({
        Title: PDFString.of(e.title),
        Parent: root,
        ...(i > 0 ? { Prev: refs[i - 1] } : {}),
        ...(i < entries.length - 1 ? { Next: refs[i + 1] } : {}),
        ...e.target,
      } as never),
    );
  });
  context.assign(
    root,
    context.obj({
      Type: 'Outlines',
      First: refs[0],
      Last: refs[refs.length - 1],
      Count: refs.length,
    }),
  );
  doc.catalog.set(PDFName.of('Outlines'), root);
}

async function namedPdf(): Promise<Uint8Array> {
  const { doc, refs } = await base(5);
  const context = doc.context;
  const notAPage = context.register(context.obj({ Type: 'Annot' }));

  // 名前木: 根 → 葉 2 枚（キーはバイト順）。
  const leafA = context.register(
    context.obj({
      Limits: [PDFHexString.of('4368617035'), PDFString.of('chap1')],
      // キーはバイト順: 'C' (0x43) < 'c' (0x63)。<4368617035> は 16 進で書いた "Chap5"
      Names: [
        PDFHexString.of('4368617035'),
        context.obj([refs[4], 'Fit']),
        PDFString.of('chap1'),
        context.obj([refs[1], 'XYZ', null, null, null]),
      ],
    } as never),
  );
  const leafB = context.register(
    context.obj({
      Limits: [PDFString.of('notapage'), PDFString.of('notapage')],
      Names: [PDFString.of('notapage'), context.obj([notAPage, 'Fit'])],
    } as never),
  );
  const treeRoot = context.register(context.obj({ Kids: [leafA, leafB] }));
  doc.catalog.set(PDFName.of('Names'), context.obj({ Dests: treeRoot }));

  // PDF 1.1 の目録の /Dests（値は /D を持つ辞書）
  doc.catalog.set(
    PDFName.of('Dests'),
    context.obj({ Chap2: context.obj({ D: [refs[2], 'Fit'] }) }),
  );

  outlines(doc, [
    { title: 'Chapter 1', target: { Dest: PDFString.of('chap1') } },
    { title: 'Chapter 2', target: { Dest: PDFName.of('Chap2') } },
    { title: 'Missing', target: { A: context.obj({ S: 'GoTo', D: PDFString.of('missing') }) } },
    { title: 'Not a page', target: { Dest: PDFString.of('notapage') } },
    // \103 = 'C'。エスケープを展開したバイト列で比べる（Annex J.3.3）
    { title: 'Chapter 5', target: { Dest: PDFString.of('\\103hap5') } },
  ]);
  doc.catalog.set(PDFName.of('OpenAction'), context.obj({ S: 'GoTo', D: PDFString.of('chap1') }));
  return doc.save({ useObjectStreams: false });
}

async function noDestsPdf(): Promise<Uint8Array> {
  const { doc } = await base(2);
  outlines(doc, [{ title: 'Chapter 1', target: { Dest: PDFString.of('chap1') } }]);
  return doc.save({ useObjectStreams: false });
}

async function brokenTreePdf(): Promise<Uint8Array> {
  const { doc } = await base(2);
  const context = doc.context;
  // 存在しないオブジェクトを指す参照
  const dangling = context.nextRef();
  doc.catalog.set(PDFName.of('Names'), context.obj({ Dests: dangling }));
  outlines(doc, [{ title: 'Chapter 1', target: { Dest: PDFString.of('chap1') } }]);
  return doc.save({ useObjectStreams: false });
}

export async function createNamedDestinationSpecimens(): Promise<NamedDestinationSpecimens> {
  const dir = mkdtempSync(join(tmpdir(), 'reader-named-'));
  const named = join(dir, 'named.pdf');
  const noDests = join(dir, 'no-dests.pdf');
  const brokenTree = join(dir, 'broken-tree.pdf');
  writeFileSync(named, await namedPdf());
  writeFileSync(noDests, await noDestsPdf());
  writeFileSync(brokenTree, await brokenTreePdf());
  return { named, noDests, brokenTree };
}
