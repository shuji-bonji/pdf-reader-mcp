/**
 * `render_page` のラスタライズをこのスレッドで行う（#27）。
 *
 * ## なぜ別スレッドか
 *
 * PDFium は WASM の中で**同期に**走る。描画が終わらない文書があると、その間
 * イベントループごと止まり、サーバは応答を返さなくなる。1 秒ごとに印を出す
 * タイマーを仕掛けて描画を呼び、印が 1 つも出ないことを実測した。
 * JavaScript 側に時限を置いても割り込めない、ということである。
 *
 * 実例（veraPDF コーパス・TWG test suite A018-pdfa2-pass-b.pdf・3,461 バイト）:
 * タイリングパターン（ISO 32000-2 §8.7.3.1）の `/YStep` が **-1.175e-38**。
 * Table 74 は XStep / YStep について「正でも負でもよいが 0 であってはならない」と
 * 書いており、この値は 0 ではないので条文には反しない。ただし 1.175e-38 は
 * float32 で表せる最小の大きさで、その間隔で敷き詰めると 10^38 枚のタイルになる。
 * 500×500 ポイントの 1 ページで、20 分待っても返らなかった。
 *
 * `worker.terminate()` は止まった PDFium を実際に止められる（3 秒で exit を実測）。
 *
 * 🔴 この例は @hyzyla/pdfium 2.x のもの。3.0.1 はこのページを何も描かずに 4 ミリ秒で
 * 返す（タイルの数に上限があるらしい）。3.x でも、関数型シェーディング（§8.7.4.5.2）の
 * PostScript 計算機関数（§7.10.5）が長いと、画素ごとに評価して数十秒以上かかる
 * （`scripts/golden-specimens-render.mjs` の冒頭）。時限の仕組みは変わらず要る。
 *
 * ## 🔴 なぜ .mjs で、なぜ何も import しないか
 *
 * このファイルは Node が**そのまま**実行する。TypeScript で書くと、Node 20 には
 * 型剥がしが無く、Node 22 でも版によっては既定で有効ではないため
 * `Unknown file extension ".ts"` で落ちる（CI の Node 20 / 22 で実際に落とした）。
 *
 * 同じ理由で、この worker は `src` の module を 1 つも import しない。
 * import すると、試験では `.ts` を読むことになり同じ壁に当たる。
 * だからここでやるのは **PDFium で画素を作るところまで**で、
 * BGRA から RGB への変換・縮小・符号化は呼び出し側で行う。
 * 画素は転送可能オブジェクトとして渡すので、複製は起きない。
 *
 * ## ファイルは要る範囲だけを読む（#59 の段階 3）
 *
 * 呼び出し側が開いたファイルの記述子（`workerData.fd`）と大きさ（`workerData.size`）を
 * 受け取り、PDFium の `FPDF_LoadCustomDocument` に読み取りの関数を渡す。PDFium は
 * 末尾の `startxref` から相互参照表を読み（ISO 32000-2 §7.5.5）、描くページに要る
 * オブジェクトの範囲だけを求めてくる。読み取りの関数は、その範囲を `fs.readSync` で
 * WASM のメモリーへ直接読む（複製を作らない）。
 *
 * 実測（2026-12-05。@hyzyla/pdfium 3.0.1、部品を直接呼んだ値）: 53.5 MiB・3,700 ページの
 * 文書の 1,500 ページ目で、読んだのは 0.99 MiB。全体を渡すと 53.5 MiB を WASM の
 * メモリーに写す。描いた画素は同じ。
 *
 * 🔴 部品はこの入口を公開していない。`PDFiumLibrary` が内側に持つ module の
 * `addFunction`（JavaScript の関数を WASM の関数の表に登録する）と
 * `_FPDF_LoadCustomDocument` を直接使う。2.x には `addFunction` が無かった。
 * どちらかが無い版では、これまでどおりファイル全体を読んで `loadDocument` に渡す。
 *
 * 🔴 `FPDF_FILEACCESS` の長さと位置は `unsigned long` で、この WASM（32 ビット）では
 * 4 GiB 未満しか表せない。それ以上のファイルは呼び出し側が断る。
 *
 * `package.json` の `build` がこのファイルを `dist/services/` へ複製する。
 */

import { fstatSync, readSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';

const post = (message, transfer) => parentPort?.postMessage(message, transfer);

/** 呼び出し側がページ番号を解決して送り返してくるのを待つ。 */
function awaitPageNumbers() {
  return new Promise((resolve) => {
    parentPort?.once('message', (message) => resolve(message.pageNumbers));
  });
}

// 🔴 パッケージ名を変数にするのは、バンドラにここを解決させないため。
// @hyzyla/pdfium は optionalDependencies にあり、無くてもサーバは起動する。
const specifier = '@hyzyla/pdfium';
const module_ = await import(specifier);
const library = await module_.PDFiumLibrary.init();

/** 読んだ量。呼び出し側へ返し、試験が「要る範囲だけを読んだ」ことを確かめる。 */
const reading = { mode: 'range', reads: 0, bytes: 0 };
/** 読み取りの関数の中で起きた失敗。PDFium には 0 を返すしか伝える手が無いので、ここに残す。 */
let readFailure = null;

/**
 * FPDF_GetLastError の値を、部品の `loadDocument` が投げるのと同じ文にする。
 * エラーの分類（`error-handler.ts`）は、この文で分けている。
 */
function loadError(lastError) {
  switch (lastError) {
    case 2:
      return new Error('File not found or could not be opened');
    case 3:
      return new Error('File not in PDF format or corrupted');
    case 4:
      return new Error('Password required or incorrect password');
    case 5:
      return new Error('Unsupported security scheme');
    case 6:
      return new Error('Page not found or content error');
    default:
      return new Error(lastError === 1 ? 'Unknown error' : `PDF Loading = ${lastError}`);
  }
}

/** 読み取りの関数の中の失敗を、呼び出し側へ渡す例外にする。 */
function throwIfReadFailed() {
  if (readFailure) throw readFailure;
}

/** 開いたファイルを、PDFium が求める範囲ごとに読ませて文書を開く。 */
function openByRange(pdfium) {
  const { fd, size } = workerData;
  const getBlock = (_param, position, buffer, length) => {
    const at = position >>> 0;
    const want = length >>> 0;
    reading.reads++;
    try {
      // SPEC-READER-COMMON-ERRORS-010: 読む前に、開いたときから書き換わっていないかを見る。
      // 🔴 文の「changed while it was being read」は error-handler.ts の FILE_CHANGED_MARK と
      // 同じにする（この worker は src を import しない）。呼び出し側がこの文で見分ける。
      const now = fstatSync(fd);
      if (now.size !== size || now.mtimeMs !== workerData.mtimeMs) {
        readFailure ??= new Error(
          `The input file "${workerData.path}" changed while it was being read ` +
            `(size ${size} → ${now.size}, modification time ${workerData.mtimeMs} → ${now.mtimeMs}).`,
        );
        return 0;
      }
      // 🔴 HEAPU8 は毎回引き直す。WASM のメモリーが育つと、前の参照は使えなくなる。
      const got = readSync(fd, pdfium.HEAPU8, buffer >>> 0, want, at);
      reading.bytes += got;
      if (got === want) return 1;
      readFailure ??= new Error(
        `The input file "${workerData.path}" changed while it was being read ` +
          `(asked for ${want} bytes at offset ${at}, got ${got}).`,
      );
    } catch (error) {
      readFailure ??= error instanceof Error ? error : new Error(String(error));
    }
    return 0;
  };
  const callback = pdfium.addFunction(getBlock, 'iiiii');
  // FPDF_FILEACCESS { unsigned long m_FileLen; m_GetBlock; void* m_Param; }（32 ビットで 12 バイト）
  const access = pdfium.wasmExports.malloc(12);
  pdfium.HEAPU32[access >> 2] = size;
  pdfium.HEAPU32[(access >> 2) + 1] = callback;
  pdfium.HEAPU32[(access >> 2) + 2] = 0;
  const documentIdx = pdfium._FPDF_LoadCustomDocument(access, 0);
  if (!documentIdx) {
    const lastError = pdfium._FPDF_GetLastError();
    pdfium.wasmExports.free(access);
    pdfium.removeFunction(callback);
    throwIfReadFailed();
    throw loadError(lastError);
  }
  // 🔴 `destroy()` が `documentPtr` を free する。ここでは FILEACCESS の構造体を渡す。
  const document_ = new module_.PDFiumDocument({
    module: pdfium,
    documentIdx,
    documentPtr: access,
  });
  return {
    document_,
    release() {
      document_.destroy();
      pdfium.removeFunction(callback);
    },
  };
}

/** 範囲読みの入口が無い版の部品では、ファイル全体を読んで渡す。 */
async function openWhole() {
  reading.mode = 'whole';
  const size = fstatSync(workerData.fd).size;
  const bytes = new Uint8Array(size);
  let offset = 0;
  while (offset < size) {
    const got = readSync(workerData.fd, bytes, offset, size - offset, offset);
    if (got === 0) break;
    offset += got;
  }
  reading.reads = 1;
  reading.bytes = offset;
  // 部品は自分のメモリーに写しを取るので、ここでは複製しない。
  const document_ = await library.loadDocument(bytes.subarray(0, offset));
  return { document_, release: () => document_.destroy() };
}

const pdfium = library.module;
const opened =
  !workerData.readWholeFile &&
  typeof pdfium?.addFunction === 'function' &&
  typeof pdfium?._FPDF_LoadCustomDocument === 'function' &&
  typeof module_.PDFiumDocument === 'function'
    ? openByRange(pdfium)
    : await openWhole();
const document_ = opened.document_;

try {
  post({ t: 'pagecount', pageCount: document_.getPageCount() });
  const pageNumbers = await awaitPageNumbers();
  post({ t: 'plan', pageNumbers });

  for (const pageNumber of pageNumbers) {
    // 🔴 描画を始める前に名乗る。返らなくなったとき、どのページで止まったかを
    // 呼び出し側が言えるようにするため。
    post({ t: 'start', page: pageNumber });

    const page = document_.getPage(pageNumber - 1);
    const { originalWidth, originalHeight } = page.getOriginalSize();

    // dpi → scale: PDF points are 1/72 inch (ISO 32000-2 §8.3.2.3).
    let scale = workerData.dpi / 72;
    if (workerData.maxWidth && originalWidth * scale > workerData.maxWidth) {
      scale = workerData.maxWidth / originalWidth;
    }

    if (originalWidth * scale * originalHeight * scale > workerData.maxPixels) {
      post({
        t: 'omit',
        page: pageNumber,
        reason:
          `${Math.round(originalWidth * scale)}×${Math.round(originalHeight * scale)} at ` +
          `${workerData.dpi} dpi exceeds the ${workerData.maxPixels.toLocaleString()} pixel ` +
          'limit. Lower dpi or pass maxWidth.',
      });
      continue;
    }

    // SPEC-READER-RENDER-PAGE-005（#82）: フォームの Widget は、フォームの環境（FPDFDOC_InitFormFillEnvironment）を
    // 作って FPDF_FFLDraw で描く。部品の既定（renderFormFields: false）では描かれず、白紙のまま返っていた。
    // 部品が渡すフォームの情報（FPDF_FORMFILLINFO の版 2・コールバックはすべて空・JavaScript の
    // 環境 m_pJsPlatform も空）では、文書の JavaScript は動かない
    const bitmap = await page.render({ scale, render: 'bitmap', renderFormFields: true });
    // 🔴 読み取りに失敗すると、PDFium はそのオブジェクトを欠いたまま描き終えることがある。
    // 欠けた画像を描けたページとして返さない。
    throwIfReadFailed();
    // 画素は転送する（複製しない）。BGRA のまま渡し、変換は呼び出し側で行う。
    const data = new Uint8Array(bitmap.data);
    post(
      {
        t: 'bitmap',
        page: pageNumber,
        width: bitmap.width,
        height: bitmap.height,
        pointWidth: originalWidth,
        pointHeight: originalHeight,
        data,
      },
      [data.buffer],
    );
  }

  post({ t: 'done', reading });
} finally {
  opened.release();
}
