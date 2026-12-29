/**
 * Page rasterisation for `render_page` (#23), through PDFium compiled to
 * WebAssembly (`@hyzyla/pdfium`).
 *
 * Why not pdf.js + a Canvas implementation: measured on this repository's own
 * fixtures (2026-08-23, Linux x64, Node 22, @napi-rs/canvas 1.0.7 and 0.1.80),
 * `page.render()` segfaults the process on any page that draws an image — and
 * an MCP server is a process, so the whole server dies, on exactly the pages
 * this tool exists for. Text-only pages rendered, but only with
 * `standardFontDataUrl` configured; without it every glyph was skipped and the
 * output was a blank page that *looked* like a successful render.
 *
 * Why the dependency is acceptable when a native addon was not (#21, #22): the
 * package is a single WASM binary with zero dependencies and no `os`/`cpu`
 * restriction — every platform installs the same bytes, so the published
 * package behaves the same everywhere `npx` runs it. It sits in
 * `optionalDependencies`: when absent, `render_page` reports that and what to
 * install, rather than failing to start the server.
 *
 * PDFium is a different engine from the pdfjs this server reads text with. That
 * is stated in the tool description rather than hidden: a rendering difference
 * between the two is possible, and pretending one engine produced both outputs
 * would misattribute any such difference.
 *
 * 🔴 描画そのものは Worker で走る（#27）。PDFium は WASM の中で同期に走るので、
 * 終わらない文書があるとイベントループごと止まり、サーバは応答を返さなくなる。
 * JavaScript 側の時限では割り込めない（タイマーの印が 1 つも出ないことを実測）。
 * `worker.terminate()` は止まった PDFium を実際に止められるので、そこに移した。
 * 詳細と実例は `page-renderer.worker.mjs` の冒頭にある。
 *
 * 🔴 **Worker が作るのは画素までで、符号化はこちら側で行う。** worker は
 * `src` の module を 1 つも import できない —— TypeScript で書くと Node 20 には
 * 型剥がしが無く、Node 22 でも版によっては既定で有効ではないので
 * `Unknown file extension ".ts"` で落ちる（CI の Node 20 / 22 で実際に落とした）。
 * だから worker は `.mjs` で、PDFium 以外に依存を持たない。画素は転送可能
 * オブジェクトとして受け取るので、複製は起きない。
 */

import { Worker } from 'node:worker_threads';
import { DEFAULT_IMAGE_QUALITY, MAX_IMAGE_PIXELS, MAX_IMAGE_RESPONSE_BYTES } from '../constants.js';
import {
  FILE_CHANGED_MARK,
  fileChangedError,
  PdfReaderError,
  validatePdfPath,
} from '../utils/error-handler.js';
import { resolvePageNumbers } from '../utils/pdf-helpers.js';
import { encodeJpeg, encodePng } from './image-encoder.js';
import { downscale, type Samples } from './image-resampler.js';
import { openPdfFile } from './pdf-file-source.js';

/** One rendered page, as an encoded image file. */
export interface RenderedPage {
  page: number;
  /** Pixel size of the returned image. */
  width: number;
  height: number;
  /** The page's size in PDF points (1/72 inch), as PDFium reports it. */
  pointWidth: number;
  pointHeight: number;
  /** The dpi the returned image works out to, after any downscale. */
  effectiveDpi: number;
  mimeType: string;
  encodedBytes: number;
  dataBase64: string;
}

/** A page that was not rendered, and why. */
export interface OmittedRender {
  page: number;
  reason: string;
}

export interface RenderResult {
  /**
   * 頼まれたページ（`pages` を文書のページ数で解決したもの）。射程の申告に使う
   * （SPEC-READER-RENDER-PAGE-002）。ページ数を読む前に止まったときは空。
   */
  requested: number[];
  pages: RenderedPage[];
  omitted: OmittedRender[];
  totalEncodedBytes: number;
  /**
   * ファイルをどう読んだか（#59 の段階 3）。`range` は描画の部品が求めた範囲だけを読んだ、
   * `whole` は全体を読んだ（範囲読みの入口が無い版の部品）。worker が最後まで走らずに
   * 止まったときは null。応答には出さない。試験が読んだ量を確かめるためのもの。
   */
  fileRead: { mode: 'range' | 'whole'; reads: number; bytes: number } | null;
}

export interface RenderOptions {
  /** Rasterisation density. Default 150 — text is legible, files stay small. */
  dpi?: number;
  /**
   * 1 ページの描画に許す時間（ミリ秒）。既定 20,000。
   * 越えたページは描画を止め、`omitted` に理由を書いて次へ進む。
   * 環境変数 `PDF_READER_RENDER_TIMEOUT_MS` でも変えられる。
   */
  pageTimeoutMs?: number;
  /** Cap on the rendered width in pixels; overrides dpi when smaller. */
  maxWidth?: number;
  format?: 'png' | 'jpeg';
  quality?: number;
  /** Response budget override, for tests. */
  maxTotalBytes?: number;
  /**
   * 範囲読みの入口があっても、ファイル全体を読んで描画の部品に渡す。範囲読みと
   * 同じ画像になることを試験で確かめるためのもの（#59 の段階 3）。ツールの引数には無い。
   */
  readWholeFile?: boolean;
}

export const DEFAULT_RENDER_DPI = 150;

/**
 * 1 ページの描画に許す時間。20 秒。
 * 大きいページを高い dpi で描くのは正当に数秒かかるので、それより十分長く取る。
 * 越えたページは「時間内に描画できなかった」として申告し、次のページへ進む。
 */
export const DEFAULT_PAGE_TIMEOUT_MS = 20_000;

/**
 * A loader that remembers only success (#34).
 *
 * A failed load used to be remembered as `null` for the life of the process, so
 * `RENDERER_MISSING_MESSAGE` ("install it … and call again") could not come
 * true without a restart — MCP hosts keep one server process for the whole
 * conversation. A failed load is now forgotten and tried again on the next
 * call. A successful one is kept as a promise, so concurrent first calls still
 * load once.
 *
 * `load` is injectable so the tests can fail the load, then succeed.
 */
export function createPdfiumLoader<T>(load: () => Promise<T>): () => Promise<T | null> {
  let pending: Promise<T> | undefined;
  return async () => {
    pending ??= load();
    const current = pending;
    try {
      return await current;
    } catch {
      // Forget the failure — unless a later call already started a new attempt.
      if (pending === current) pending = undefined;
      return null;
    }
  };
}

/**
 * `@hyzyla/pdfium` を読み込んで初期化できるかを、新しい worker のスレッドで確かめる。
 * できなければ reject する。
 *
 * 🔴 本体のスレッドで `import('@hyzyla/pdfium')` しない。Node.js 24 以降は、パッケージが
 * 無かったことをスレッドごとに覚えるので、部品を後から入れても同じスレッドの `import()` は
 * 失敗し続ける（0.53.0 まではこれで SPEC-READER-RENDER-PAGE-001 を満たせなかった）。
 * 新しい worker はこの記憶を持たない。実測は `pdfium-probe.worker.mjs` の冒頭にある。
 *
 * `workerUrl` は試験のためのもの（部品を出し入れできる場所に置いた複製を指す）。
 */
export function probePdfium(
  workerUrl: URL = new URL('./pdfium-probe.worker.mjs', import.meta.url),
): Promise<true> {
  return new Promise<true>((resolve, reject) => {
    const worker = new Worker(workerUrl);
    let ready = false;
    worker.once('message', () => {
      ready = true;
      resolve(true);
    });
    worker.once('error', reject);
    worker.once('exit', () => {
      if (!ready) reject(new Error('the renderer probe exited before reporting'));
    });
  });
}

/**
 * Whether `@hyzyla/pdfium` can be loaded here.
 *
 * The package is optional, and the server must start (and every other tool
 * must work) without it. A failure is asked again on the next call, each time
 * from a new worker thread; a success is kept.
 */
const loadPdfium = createPdfiumLoader(() => probePdfium());

/** True when the renderer is available in this installation. */
export async function rendererAvailable(): Promise<boolean> {
  return (await loadPdfium()) !== null;
}

/**
 * 描画の部品が読み込めないときのエラー。§2.3 の形で返す（SPEC-READER-COMMON-ERRORS-001・002）。
 * 0.18.1 までは `RENDERER_MISSING_MESSAGE` を平文のまま返していた。
 * `retryable` は true（部品を入れれば同じプロセスで通る。SPEC-READER-RENDER-PAGE-001）。
 */
export function rendererNotAvailableError(): PdfReaderError {
  return new PdfReaderError(
    RENDERER_MISSING_MESSAGE,
    'RENDERER_NOT_AVAILABLE',
    'This server retries loading the renderer on every call, so after installing it, call ' +
      'render_page again without restarting.',
    'RENDERER_NOT_AVAILABLE',
    undefined,
    { cause: 'optional dependency @hyzyla/pdfium could not be loaded' },
  );
}

export const RENDERER_MISSING_MESSAGE =
  'render_page needs the optional dependency @hyzyla/pdfium (PDFium compiled to ' +
  'WebAssembly), which is not installed here. Install it next to this server — ' +
  '`npm install @hyzyla/pdfium` — and call again. Every other tool works without it.';

/** BGRA (PDFium's output order) to RGB, dropping alpha against white. */
function bgraToRgb(width: number, height: number, bgra: Uint8Array): Samples {
  const data = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const alpha = bgra[i * 4 + 3] / 255;
    // PDFium fills the bitmap with opaque white before drawing, so alpha is
    // normally 255; the blend is kept for the transparent-background case.
    data[i * 3] = Math.round(bgra[i * 4 + 2] * alpha + 255 * (1 - alpha));
    data[i * 3 + 1] = Math.round(bgra[i * 4 + 1] * alpha + 255 * (1 - alpha));
    data[i * 3 + 2] = Math.round(bgra[i * 4] * alpha + 255 * (1 - alpha));
  }
  return { width, height, channels: 3, data };
}

/**
 * Render the requested pages to PNG or JPEG.
 *
 * Pages are rendered in order until the byte budget is reached; the rest are
 * reported in `omitted` with the reason, mirroring `read_images` (#22).
 */
export async function renderPages(
  filePath: string,
  pages: string,
  options: RenderOptions = {},
): Promise<RenderResult> {
  if (!(await rendererAvailable())) throw rendererNotAvailableError();

  const format = options.format ?? 'png';
  const quality = options.quality ?? DEFAULT_IMAGE_QUALITY;
  const budget = options.maxTotalBytes ?? MAX_IMAGE_RESPONSE_BYTES;
  const fromEnv = Number(process.env.PDF_READER_RENDER_TIMEOUT_MS);
  const timeoutMs =
    options.pageTimeoutMs ??
    (Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_PAGE_TIMEOUT_MS);

  // 🔴 ページ番号の解決とファイルを開くのは、ここで済ませる。Worker は src の
  // module を import しない（冒頭の説明）。
  // ファイルは開くだけで読まない。worker が記述子から、描画の部品が求める範囲だけを
  // 読む（#59 の段階 3）。記述子はプロセスで共有されるので、worker からそのまま読める。
  validatePdfPath(filePath);
  // 🔴 描画の部品の限界は、大きさの上限より先に確かめる。上限を超えたときの
  // FILE_TOO_LARGE は上限を上げるよう案内するが、4 GiB 以上は上げても描けない
  // （0.26.0 はこの順が逆で、行き止まりの案内をしていた。SPEC-READER-RENDER-PAGE-004）
  const { handle, size, mtimeMs } = await openPdfFile(filePath, {
    beforeSizeLimit: (bytes) => {
      if (bytes > MAX_RENDERER_FILE_BYTES) throw rendererFileTooLargeError(bytes);
    },
  });
  try {
    return await renderOpenedFile(handle.fd, size, mtimeMs, filePath, pages, options, {
      format,
      quality,
      budget,
      timeoutMs,
    });
  } finally {
    // 🔴 閉じるのは worker が止まった後（`renderOpenedFile` は worker の終了を待って返る）。
    // 先に閉じると、同じ番号の記述子が別のファイルに使われ、worker が別のファイルを読みうる。
    await handle.close().catch(() => undefined);
  }
}

/**
 * 描画の部品のファイルの長さと位置は 32 ビットの符号なし整数（`FPDF_FILEACCESS` の
 * `unsigned long`。この WASM は 32 ビット）。4 GiB 以上のファイルは位置を表せない。
 * 断るときの code は `RENDERER_LIMIT_EXCEEDED`（`retryable: false`）。大きさの上限を
 * 上げても通らないので、`FILE_TOO_LARGE`（`retryable: true`）にはしない
 * （SPEC-READER-RENDER-PAGE-004）。
 */
export const MAX_RENDERER_FILE_BYTES = 0xffff_ffff;

function rendererFileTooLargeError(size: number): PdfReaderError {
  return new PdfReaderError(
    `The file is ${size.toLocaleString()} bytes. render_page can address at most ` +
      `${MAX_RENDERER_FILE_BYTES.toLocaleString()} bytes (4 GiB - 1).`,
    'RENDERER_LIMIT_EXCEEDED',
    'This is a limit of the renderer this server uses (its file offsets are 32-bit), not a ' +
      'limit of the PDF format and not a setting of this server. The other tools are not ' +
      'affected by it.',
    'RENDERER_LIMIT_EXCEEDED',
    undefined,
    { sizeBytes: size, limitBytes: MAX_RENDERER_FILE_BYTES },
  );
}

async function renderOpenedFile(
  fd: number,
  size: number,
  mtimeMs: number,
  filePath: string,
  pages: string,
  options: RenderOptions,
  settings: { format: 'png' | 'jpeg'; quality: number; budget: number; timeoutMs: number },
): Promise<RenderResult> {
  const { format, quality, budget, timeoutMs } = settings;

  // 🔴 拡張子は .mjs 固定。src からも dist からも、Node がそのまま実行できる形。
  const workerUrl = new URL('./page-renderer.worker.mjs', import.meta.url);

  const rendered: RenderedPage[] = [];
  const omitted: OmittedRender[] = [];
  let totalEncodedBytes = 0;
  let planned: number[] | null = null;
  let inFlight: number | null = null;
  let fileRead: RenderResult['fileRead'] = null;

  await new Promise<void>((resolve, reject) => {
    const worker = new Worker(workerUrl, {
      workerData: {
        fd,
        size,
        mtimeMs,
        path: filePath,
        readWholeFile: options.readWholeFile === true,
        dpi: options.dpi ?? DEFAULT_RENDER_DPI,
        maxWidth: options.maxWidth,
        maxPixels: MAX_IMAGE_PIXELS,
      },
    });

    let timer: NodeJS.Timeout;
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // 🔴 worker が止まりきってから返す。呼び出し側はその後でファイルを閉じる。
      void worker.terminate().finally(() => {
        if (error) reject(error);
        else resolve();
      });
    };

    /**
     * 🔴 時限はメッセージが届くたびに引き直す。1 ページごとの予算であって、
     * 呼び出し全体の予算ではない —— 10 ページを 5 秒ずつ描くのは正常な仕事である。
     */
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // 止まったページと、まだ始まっていないページを、理由付きで申告する。
        // 🔴 黙って落とすと「描画するものが無かった」と見分けが付かなくなる。
        const stuck = inFlight;
        if (stuck !== null) {
          omitted.push({
            page: stuck,
            reason:
              `rendering did not finish within ${timeoutMs} ms and was stopped. ` +
              'A page can take unbounded time to rasterise — for example a ' +
              'function-based shading (ISO 32000-2 §8.7.4.5.2) whose PostScript ' +
              'calculator function (§7.10.5) runs a very long program for every pixel, ' +
              'so the time grows with the program and with the pixels. Lower dpi ' +
              'or pass maxWidth if the page is merely large; otherwise this page ' +
              'cannot be rasterised here.',
          });
        }
        for (const page of planned ?? []) {
          if (stuck !== null && page > stuck) {
            omitted.push({
              page,
              reason: `not attempted — rendering stopped at page ${stuck}.`,
            });
          }
        }
        finish();
      }, timeoutMs);
    };
    arm();

    worker.on('message', (message: Record<string, unknown>) => {
      arm();
      switch (message.t) {
        case 'pagecount': {
          try {
            planned = resolvePageNumbers(pages, message.pageCount as number);
          } catch (error) {
            finish(error instanceof Error ? error : new Error(String(error)));
            return;
          }
          worker.postMessage({ pageNumbers: planned });
          return;
        }
        case 'plan':
          planned = message.pageNumbers as number[];
          return;
        case 'start':
          inFlight = message.page as number;
          return;
        case 'bitmap': {
          // 画素を受け取ってから符号化する。ここは有界な仕事なので、
          // 止まる心配があるのは worker の側だけ。
          inFlight = null;
          const pageNumber = message.page as number;
          const pointWidth = message.pointWidth as number;
          let samples = bgraToRgb(
            message.width as number,
            message.height as number,
            message.data as Uint8Array,
          );
          if (options.maxWidth && samples.width > options.maxWidth) {
            samples = downscale(samples, options.maxWidth);
          }
          const encoded =
            format === 'jpeg'
              ? encodeJpeg(samples.width, samples.height, 3, samples.data, quality)
              : encodePng(samples.width, samples.height, 2, 8, samples.data);

          if (totalEncodedBytes + encoded.length > budget) {
            omitted.push({
              page: pageNumber,
              reason:
                `${encoded.length.toLocaleString()} bytes would take the response past the ` +
                `${budget.toLocaleString()}-byte budget. Render fewer pages per call, ` +
                'lower dpi, or pass format: "jpeg".',
            });
            arm();
            return;
          }

          totalEncodedBytes += encoded.length;
          rendered.push({
            page: pageNumber,
            width: samples.width,
            height: samples.height,
            pointWidth: Math.round(pointWidth),
            pointHeight: Math.round(message.pointHeight as number),
            effectiveDpi: Math.round((samples.width / pointWidth) * 72),
            mimeType: format === 'jpeg' ? 'image/jpeg' : 'image/png',
            encodedBytes: encoded.length,
            dataBase64: encoded.toString('base64'),
          });
          // 🔴 符号化のあとで時限を引き直す。符号化の時間を worker の予算から引かない。
          arm();
          return;
        }
        case 'omit':
          inFlight = null;
          omitted.push({ page: message.page as number, reason: message.reason as string });
          return;
        case 'done':
          fileRead = message.reading as RenderResult['fileRead'];
          finish();
          return;
      }
    });

    // worker から戻る例外は PdfReaderError の形を保たない。書き換えの印があれば組み直す
    // （SPEC-READER-COMMON-ERRORS-010）
    worker.on('error', (error) =>
      finish(
        error.message.includes(FILE_CHANGED_MARK)
          ? fileChangedError(filePath, error.message)
          : error,
      ),
    );
    worker.on('exit', () => finish());
  });

  return { requested: planned ?? [], pages: rendered, omitted, totalEncodedBytes, fileRead };
}
