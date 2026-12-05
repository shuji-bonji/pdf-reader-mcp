/**
 * エラー応答の契約のうち、実ファイルでは作れない状況（openspec/specs/common-errors）
 *
 * - 分類できない例外（サーバーの故障）
 * - 描画の部品が読み込めない状態の render_page
 * - サーバーが返しうるすべての code の retryable
 *
 * 実ファイルで作れる状況は tests/e2e/18-common-errors.test.ts が測る。
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/page-renderer.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/services/page-renderer.js')>();
  return { ...original, rendererAvailable: async () => false };
});

import {
  MAX_DOWNLOAD_SIZE_ENV,
  MAX_FILE_SIZE_ENV,
  maxDownloadSizeBytes,
  maxFileSizeBytes,
} from '../../src/constants.js';
import { type LawErrorCode, makeError } from '../../src/errors.js';
import { fileTooLargeError, handleStructuredError } from '../../src/utils/error-handler.js';

const TOP_LEVEL = new Set(['error', 'code', 'retryable', 'hint', 'next_actions', 'detail']);

type ToolResult = { content: Array<{ type: string; text?: string }>; isError?: boolean };
type Handler = (params: unknown) => Promise<ToolResult>;

async function renderPageWithoutRenderer() {
  const { registerRenderPage } = await import('../../src/tools/tier1/render-page.js');
  let handler: Handler | null = null;
  registerRenderPage({
    registerTool: (_name: string, _def: unknown, fn: Handler) => {
      handler = fn;
    },
  } as never);
  if (!handler) throw new Error('render_page did not register');
  const result = await (handler as Handler)({ file_path: '/tmp/any.pdf', pages: '1' });
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: Record<string, unknown> | undefined;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { isError: result.isError === true, text, body };
}

/** サーバーが返しうる code（SPEC-READER-COMMON-ERRORS-002・004） */
const ALL_CODES: Record<LawErrorCode, boolean> = {
  INVALID_ARGUMENT: true,
  SOURCE_TIMEOUT: true,
  SOURCE_UNAVAILABLE: true,
  RENDERER_NOT_AVAILABLE: true,
  FILE_TOO_LARGE: true,
  DOC_NOT_FOUND: false,
  INVALID_PDF: false,
  ENCRYPTED_PDF: false,
  UNSUPPORTED_PDF_FEATURE: false,
  RENDERER_LIMIT_EXCEEDED: false,
  SOURCE_API_ERROR: false,
  INTERNAL_ERROR: false,
};

describe('common-errors（実ファイルでは作れない状況）', () => {
  it('SPEC-READER-COMMON-ERRORS-001 故障のエラーも形どおり', () => {
    const err = handleStructuredError(new Error('something inside the server broke'));
    expect(err.code).toBe('INTERNAL_ERROR');
    expect(err.error).toBe('something inside the server broke');
    expect(err.retryable).toBe(false);
    for (const k of Object.keys(err)) expect(TOP_LEVEL.has(k), k).toBe(true);
  });

  it('SPEC-READER-COMMON-ERRORS-001 描画の部品が無いときも JSON で返す', async () => {
    const res = await renderPageWithoutRenderer();
    expect(res.isError).toBe(true);
    expect(res.body, res.text).toBeTypeOf('object');
    for (const k of Object.keys(res.body ?? {})) expect(TOP_LEVEL.has(k), k).toBe(true);
  });

  it('SPEC-READER-COMMON-ERRORS-002 描画の部品が無いときは RENDERER_NOT_AVAILABLE', async () => {
    const res = await renderPageWithoutRenderer();
    expect(res.body?.code).toBe('RENDERER_NOT_AVAILABLE');
    expect(res.body?.error).toContain('@hyzyla/pdfium');
    expect(res.body?.error).toContain('npm install');
  });

  it('SPEC-READER-COMMON-ERRORS-004 描画の部品が無いときは再試行できる', async () => {
    const res = await renderPageWithoutRenderer();
    expect(res.body?.retryable).toBe(true);
  });

  it('SPEC-READER-COMMON-ERRORS-004 すべての code に値が決まっている', () => {
    const got = Object.fromEntries(
      Object.keys(ALL_CODES).map((code) => [code, makeError(code as LawErrorCode, 'x').retryable]),
    );
    expect(got).toEqual(ALL_CODES);
  });
});

describe('SPEC-READER-COMMON-ERRORS-008 入力を読めないファイルシステムのエラーは INVALID_ARGUMENT にする', () => {
  const errno = (code: string, path: string) =>
    Object.assign(new Error(`${code}: something happened, open '${path}'`), { code, path });

  it('SPEC-READER-COMMON-ERRORS-008 EACCES の例外の分類', () => {
    const original = errno('EACCES', '/tmp/locked.pdf');
    const err = handleStructuredError(original);
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.retryable).toBe(true);
    expect(err.detail?.reason).toBe('PERMISSION_DENIED');
    expect(err.detail?.path).toBe('/tmp/locked.pdf');
    expect(err.detail?.cause).toBe(original.message);
  });

  it('SPEC-READER-COMMON-ERRORS-008 存在しないパスは今までどおり DOC_NOT_FOUND', () => {
    expect(handleStructuredError(errno('ENOENT', '/tmp/none.pdf')).code).toBe('DOC_NOT_FOUND');
  });
});

describe('SPEC-READER-COMMON-ERRORS-009 サイズの上限は環境変数で変えられ、FILE_TOO_LARGE は実際の上限と変え方を書く', () => {
  const saved = {
    file: process.env[MAX_FILE_SIZE_ENV],
    download: process.env[MAX_DOWNLOAD_SIZE_ENV],
  };
  const set = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  afterEach(() => {
    set(MAX_FILE_SIZE_ENV, saved.file);
    set(MAX_DOWNLOAD_SIZE_ENV, saved.download);
  });

  // 🔴 0.27.0 から 2 つの既定は別の値（ローカル 200 MiB・read_url 50 MiB）。
  // 50 MiB の 2 つの Scenario は名前を残し、read_url について確かめる
  // （OpenSpec 1.14.1 は MODIFIED で Scenario を消せない。change raise-default-file-size-limit）
  it('SPEC-READER-COMMON-ERRORS-009 設定が無いときの上限は 50 MiB', () => {
    set(MAX_DOWNLOAD_SIZE_ENV, undefined);
    expect(maxDownloadSizeBytes()).toBe(52_428_800);
  });

  it('SPEC-READER-COMMON-ERRORS-009 正の数でない値は 50 MiB として扱う', () => {
    for (const value of ['abc', '0', '-5', '', '  ', 'Infinity', 'NaN', '10MB']) {
      set(MAX_DOWNLOAD_SIZE_ENV, value);
      expect(maxDownloadSizeBytes(), JSON.stringify(value)).toBe(52_428_800);
    }
    // 対照: 正の数は効く
    set(MAX_DOWNLOAD_SIZE_ENV, '1');
    expect(maxDownloadSizeBytes()).toBe(1_048_576);
  });

  it('SPEC-READER-COMMON-ERRORS-009 設定が無いときのローカルのファイルの上限は 200 MiB', () => {
    set(MAX_FILE_SIZE_ENV, undefined);
    set(MAX_DOWNLOAD_SIZE_ENV, undefined);
    expect(maxFileSizeBytes()).toBe(209_715_200);
    expect(maxDownloadSizeBytes()).toBe(52_428_800);
  });

  it('SPEC-READER-COMMON-ERRORS-009 ローカルのファイルの上限も正の数でない値は既定として扱う', () => {
    for (const value of ['abc', '0', '-5', '', '  ', 'Infinity', 'NaN', '10MB']) {
      set(MAX_FILE_SIZE_ENV, value);
      expect(maxFileSizeBytes(), JSON.stringify(value)).toBe(209_715_200);
    }
    // 対照: 正の数は効く（上の期待が「何を入れても 200」で通っているのではない）
    set(MAX_FILE_SIZE_ENV, '1');
    expect(maxFileSizeBytes()).toBe(1_048_576);
    set(MAX_FILE_SIZE_ENV, '53.6');
    expect(maxFileSizeBytes()).toBe(Math.floor(53.6 * 1_048_576));
    // ローカルの値は read_url の上限を変えない
    set(MAX_DOWNLOAD_SIZE_ENV, undefined);
    expect(maxDownloadSizeBytes()).toBe(52_428_800);
  });

  it('文の照合で来る FILE_TOO_LARGE の hint は、2 つの既定を別々に書く', () => {
    const err = handleStructuredError(new Error('The file is too large'));
    expect(err.code).toBe('FILE_TOO_LARGE');
    expect(err.hint).toContain(`${MAX_FILE_SIZE_ENV} (in MiB, default 200)`);
    expect(err.hint).toContain(`${MAX_DOWNLOAD_SIZE_ENV} (in MiB, default 50)`);
    expect(err.hint).not.toContain('both in MiB');
  });

  /**
   * 🔴 0.25.0（#59 の段階 2b）から、全体を読まないツールがある。hint の文は
   * 0.26.0 まで「1 ページを頼んでも全体を読む」と書いていたが、テストが固定して
   * いなかったので古いまま残った（change render-page-limit-before-size-limit）。
   */
  it('FILE_TOO_LARGE の hint は、1 ページを頼んでも全体を読むとは書かない', () => {
    const err = handleStructuredError(
      fileTooLargeError({
        subject: 'The file',
        sizeBytes: 60 * 1_048_576,
        limitBytes: 50 * 1_048_576,
        envVar: MAX_FILE_SIZE_ENV,
      }),
    );
    expect(err.hint).not.toContain('even when you ask for one page');
    // 0.28.0 から、全ページ・全オブジェクトを回らないツールは要る範囲だけを読む（#59 の段階 4）
    expect(err.hint).not.toContain('Most tools read the whole file');
    // 0.29.0 から、上限は全体を読む読みにだけ当たる（#59 の段階 5・案 C）
    expect(err.hint).toContain('The limit applies only to reads that load the whole file');
    expect(err.hint).toContain('Tools that read only the ranges they need are not limited');
  });
});
