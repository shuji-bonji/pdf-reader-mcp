/**
 * 応答の上限（25,000 文字）を超える検体を、その場で組み立てる（#69）。
 *
 * - `manyPages`: 30 ページ。各ページに約 1,800 字の本文（全ページで約 54,000 字）
 * - `onePageHuge`: 1 ページに約 40,000 字の本文（1 ページだけで上限を超える）
 * - `manyBookmarks`: 1 ページ・しおり 400 項目（題名は 60 字ほど）
 * - `manyEmptyPages`: 注釈も本文も無い 3,000 ページ（`inspect_annotations` の `byPage` が上限を超える。#79）
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName, type PDFRef, PDFString, StandardFonts } from 'pdf-lib';

export interface LongResponseSpecimens {
  manyPages: string;
  onePageHuge: string;
  manyBookmarks: string;
  manyEmptyPages: string;
}

const LINE = 'The quick brown fox jumps over the lazy dog, again and again ';

async function textPdf(pages: number, linesPerPage: number, size: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 1; p <= pages; p++) {
    const page = doc.addPage([595, 842]);
    for (let l = 0; l < linesPerPage; l++) {
      page.drawText(`p${p} l${l} ${LINE}`, {
        x: 10,
        y: 830 - (l % 160) * 5,
        size,
        font,
      });
    }
  }
  return doc.save();
}

async function emptyPagesPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let p = 0; p < pages; p++) doc.addPage([595, 842]);
  return doc.save();
}

async function bookmarksPdf(count: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('Bookmarks', { x: 50, y: 780, size: 16, font });
  const context = doc.context;
  const outlinesRef = context.nextRef();
  const refs: PDFRef[] = Array.from({ length: count }, () => context.nextRef());
  refs.forEach((ref, i) => {
    context.assign(
      ref,
      context.obj({
        Title: PDFString.of(`Chapter ${i + 1} - Common information repository - controls`),
        Parent: outlinesRef,
        ...(i > 0 ? { Prev: refs[i - 1] } : {}),
        ...(i < count - 1 ? { Next: refs[i + 1] } : {}),
        Dest: [page.ref, 'Fit'],
      }),
    );
  });
  context.assign(
    outlinesRef,
    context.obj({ Type: 'Outlines', First: refs[0], Last: refs[count - 1], Count: count }),
  );
  doc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  return doc.save();
}

export async function createLongResponseSpecimens(): Promise<LongResponseSpecimens> {
  const dir = mkdtempSync(join(tmpdir(), 'reader-long-'));
  const manyPages = join(dir, 'many-pages.pdf');
  const onePageHuge = join(dir, 'one-page-huge.pdf');
  const manyBookmarks = join(dir, 'many-bookmarks.pdf');
  writeFileSync(manyPages, await textPdf(30, 25, 9));
  writeFileSync(onePageHuge, await textPdf(1, 560, 3));
  const manyEmptyPages = join(dir, 'many-empty-pages.pdf');
  writeFileSync(manyBookmarks, await bookmarksPdf(400));
  writeFileSync(manyEmptyPages, await emptyPagesPdf(3_000));
  return { manyPages, onePageHuge, manyBookmarks, manyEmptyPages };
}
