/**
 * render_page の描画の部品（@hyzyla/pdfium）の読み込み（#34）
 *
 * 読み込みに失敗した結果をプロセスに覚えると、「入れて、もう一度呼んで」の案内に
 * 従っても起動し直すまで描画できない。読み込みを差し替えて、失敗は覚えず
 * 成功だけを使い回すことを測る。最後の 1 件は、Node.js のパッケージの解決を実際に通す
 * （Node.js 24 以降は、無かったことをスレッドごとに覚える）。
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createPdfiumLoader, probePdfium } from '../../src/services/page-renderer.js';

describe('render_page の描画の部品の読み込み', () => {
  it('SPEC-READER-RENDER-PAGE-001 読み込みに失敗した後で部品が入ると、次の呼び出しで読み込む', async () => {
    const library = { id: 'pdfium' };
    let installed = false;
    let calls = 0;
    const load = createPdfiumLoader(async () => {
      calls++;
      if (!installed) throw new Error("Cannot find package '@hyzyla/pdfium'");
      return library;
    });

    expect(await load()).toBeNull();
    installed = true;
    expect(await load()).toBe(library);
    expect(calls).toBe(2);
  });

  it('SPEC-READER-RENDER-PAGE-001 読み込みに成功した部品は 2 回目に読み込み直さない', async () => {
    const library = { id: 'pdfium' };
    let calls = 0;
    const load = createPdfiumLoader(async () => {
      calls++;
      return library;
    });

    const [a, b] = await Promise.all([load(), load()]);
    const c = await load();
    expect(a).toBe(library);
    expect(b).toBe(library);
    expect(c).toBe(library);
    expect(calls).toBe(1);
  });

  it('SPEC-READER-RENDER-PAGE-001 部品が無いことを確かめた後で部品を入れると、同じプロセスの次の確認で読み込める（Node.js の解決を通す）', async (context) => {
    // 🔴 偽の読み込みではなく、Node.js のパッケージの解決を実際に通す。
    // Node.js 24 以降は「パッケージが無かった」ことをスレッドごとに覚えるので、
    // 本体のスレッドで import() し直す作り（0.53.0 まで）は、ここで 2 回目も失敗する。
    const installed = join(process.cwd(), 'node_modules', '@hyzyla', 'pdfium');
    if (!existsSync(join(installed, 'package.json'))) {
      context.skip('@hyzyla/pdfium が入っていない');
      return;
    }
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'reader-pdfium-probe-')));
    try {
      // 部品の無い node_modules を持つ置き場に、確認の worker を複製する
      mkdirSync(join(root, 'app'));
      mkdirSync(join(root, 'node_modules'));
      const workerPath = join(root, 'app', 'pdfium-probe.worker.mjs');
      copyFileSync(
        fileURLToPath(new URL('../../src/services/pdfium-probe.worker.mjs', import.meta.url)),
        workerPath,
      );
      const load = createPdfiumLoader(() => probePdfium(pathToFileURL(workerPath)));

      expect(await load()).toBeNull();
      expect(await load()).toBeNull();

      cpSync(installed, join(root, 'node_modules', '@hyzyla', 'pdfium'), { recursive: true });
      expect(await load()).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
