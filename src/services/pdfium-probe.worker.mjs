/**
 * 描画の部品（@hyzyla/pdfium）を読み込めるかを、別のスレッドで確かめる worker。
 *
 * 🔴 なぜ本体のスレッドで `import('@hyzyla/pdfium')` しないか（Node.js 24 以降）。
 * Node.js 24 以降は、パッケージの `package.json` が無かったことをスレッドごとに覚える。
 * 部品が無い状態で 1 度 `import()` すると、その後で部品を入れても、同じスレッドの
 * `import()`・`import.meta.resolve()`・`require()` は
 * `Cannot find package '…/node_modules/@hyzyla/pdfium/index.js'` で失敗し続ける
 * （実測 2026-12-29。Node.js 24.24.0 と 26 系。22.24.0 では起きない）。
 * このため、0.53.0 までの「読み込みの失敗を覚えず、次の呼び出しで `import()` し直す」
 * だけでは、Node.js 24 以降で SPEC-READER-RENDER-PAGE-001 を満たせなかった。
 *
 * 新しい worker のスレッドは、この記憶を持たずに始まる（同じ実測で確認）。
 * だから確かめるたびに新しい worker を起こす。描画の worker
 * （`page-renderer.worker.mjs`）も呼び出しごとに新しいので、同じ理由で影響を受けない。
 *
 * `.mjs` で書く理由は `page-renderer.worker.mjs` の冒頭と同じ。
 */

import { parentPort } from 'node:worker_threads';

// パッケージ名を変数にするのは、バンドラにここを解決させないため。
const specifier = '@hyzyla/pdfium';
const module_ = await import(specifier);
// 初期化（WASM の読み込み）まで通ることを確かめる。描画の worker が最初に行うのと同じ手順。
await module_.PDFiumLibrary.init();
parentPort?.postMessage({ t: 'ready' });
