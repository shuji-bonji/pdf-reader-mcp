/**
 * 36 - render_page はフォームの Widget の外観を描く（#82・spec PR #109）
 *
 * SPEC-READER-RENDER-PAGE-005: 値を入れたテキストフィールドとチェックボックス（外観ストリームあり）を
 * 描く。フォームの無いページの画像は変えない。文書の JavaScript は動かさない。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { rendererAvailable, renderPages } from '../../src/services/page-renderer.js';
import { FIXTURES } from './setup.js';

const available = await rendererAvailable();

/** テキストフィールドの矩形（ページ座標、左下原点） */
const FIELD = { x: 50, y: 200, width: 200, height: 30 };
/** チェックボックスの矩形 */
const CHECK = { x: 50, y: 120, width: 24, height: 24 };

async function formPdf(withJavaScript: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 300]);
  const form = doc.getForm();
  const name = form.createTextField('name');
  name.setText('Taro Yamada');
  name.addToPage(page, FIELD);
  const agree = form.createCheckBox('agree');
  agree.addToPage(page, CHECK);
  agree.check();
  if (withJavaScript) {
    // 動けば値を書き換えて外観が変わる JavaScript（開いたとき・表示の書式）
    const js = "this.getField('name').value = 'HACKED HACKED HACKED';";
    doc.catalog.set(
      PDFName.of('OpenAction'),
      doc.context.obj({ S: 'JavaScript', JS: PDFString.of(js) }),
    );
    name.acroField.dict.set(
      PDFName.of('AA'),
      doc.context.obj({
        F: doc.context.obj({ S: 'JavaScript', JS: PDFString.of("event.value = 'HACKED';") }),
      }),
    );
  }
  return doc.save();
}

let dir: string;
let form: string;
let formJs: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'render-form-'));
  form = join(dir, 'form.pdf');
  formJs = join(dir, 'form-js.pdf');
  writeFileSync(form, await formPdf(false));
  writeFileSync(formJs, await formPdf(true));
});

/** 画像を復号し、ページ座標の矩形（72 dpi 換算で scale 倍）の中の暗い画素を数える */
async function inkIn(
  dataBase64: string,
  rect: { x: number; y: number; width: number; height: number },
  pageHeight: number,
  scale: number,
): Promise<number> {
  const { width, height, data, stride } = await decode(dataBase64);
  const x0 = Math.floor(rect.x * scale);
  const x1 = Math.ceil((rect.x + rect.width) * scale);
  // 画像は上が原点、ページは下が原点
  const y0 = Math.floor((pageHeight - rect.y - rect.height) * scale);
  const y1 = Math.ceil((pageHeight - rect.y) * scale);
  let ink = 0;
  for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
      if (data[(y * width + x) * stride] < 128) ink++;
    }
  }
  return ink;
}

/** PNG を pdf-lib + pdfjs で復号する（13-render-page と同じ往復） */
async function decode(dataBase64: string) {
  const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const bytes = new Uint8Array(Buffer.from(dataBase64, 'base64'));
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(bytes);
  const page = doc.addPage([image.width, image.height]);
  page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  const parsed = await getDocument({ data: await doc.save(), verbosity: 0 }).promise;
  const first = await parsed.getPage(1);
  const ops = await first.getOperatorList();
  let name: string | null = null;
  for (let i = 0; i < ops.fnArray.length; i++) {
    if (ops.fnArray[i] === OPS.paintImageXObject) name = ops.argsArray[i][0] as string;
  }
  if (!name) throw new Error('no image in round-trip PDF');
  const pool = name.startsWith('g_') ? first.commonObjs : first.objs;
  const decoded = await new Promise<{
    data: Uint8Array;
    kind: number;
    width: number;
    height: number;
  }>((resolve) => pool.get(name as string, resolve as never));
  await parsed.destroy();
  const stride = decoded.kind === 3 ? 4 : decoded.kind === 2 ? 3 : 1;
  return { width: decoded.width, height: decoded.height, data: decoded.data, stride };
}

/** 部品を直接呼んで、生の画素を得る（フォームの環境の有無を比べるため） */
async function rawBitmap(bytes: Uint8Array, renderFormFields: boolean): Promise<Uint8Array> {
  const specifier = '@hyzyla/pdfium';
  const { PDFiumLibrary } = await import(specifier);
  const library = await PDFiumLibrary.init();
  const document_ = await library.loadDocument(bytes);
  try {
    const bitmap = await document_
      .getPage(0)
      .render({ scale: 1, render: 'bitmap', renderFormFields });
    return new Uint8Array(bitmap.data);
  } finally {
    document_.destroy();
    library.destroy();
  }
}

describe.skipIf(!available)('SPEC-READER-RENDER-PAGE-005 フォームの Widget の外観を描く', () => {
  it('SPEC-READER-RENDER-PAGE-005 値を入れたフォーム', async () => {
    const result = await renderPages(form, '1', { dpi: 72 });
    const page = result.pages[0];
    expect(page.width).toBe(400);
    // 「Taro Yamada」の文字とフィールドの枠が描かれている
    expect(await inkIn(page.dataBase64, FIELD, 300, 1)).toBeGreaterThan(50);
    // チェックの印が描かれている
    expect(await inkIn(page.dataBase64, CHECK, 300, 1)).toBeGreaterThan(20);
  });

  it('SPEC-READER-RENDER-PAGE-005 フォームの無いページ', async () => {
    const { readFileSync } = await import('node:fs');
    const bytes = new Uint8Array(readFileSync(FIXTURES.simple));
    // フォームの環境を作って描いても、作らずに描いた画像と同じ画素になる
    expect(
      Buffer.from(await rawBitmap(bytes, true)).equals(Buffer.from(await rawBitmap(bytes, false))),
    ).toBe(true);
  });

  it('SPEC-READER-RENDER-PAGE-005 文書の JavaScript は動かさない', async () => {
    const { readFileSync } = await import('node:fs');
    // 値を書き換える JavaScript を持つ文書も、持たない文書と同じ画素になる
    const plain = await rawBitmap(new Uint8Array(readFileSync(form)), true);
    const scripted = await rawBitmap(new Uint8Array(readFileSync(formJs)), true);
    expect(Buffer.from(scripted).equals(Buffer.from(plain))).toBe(true);
    const viaTool = await renderPages(formJs, '1', { dpi: 72 });
    expect(await inkIn(viaTool.pages[0].dataBase64, FIELD, 300, 1)).toBeGreaterThan(50);
  });
});
