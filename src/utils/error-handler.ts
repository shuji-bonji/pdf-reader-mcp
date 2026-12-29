/**
 * Unified error handling for pdf-reader-mcp.
 *
 * v0.6.0+ では houki-hub family-compatible な構造化エラー (`LawServiceError`)
 * を返す `handleStructuredError()` を提供する。
 * 既存の `handleError()` は内部で同関数を呼び、後方互換のため文字列を返す。
 *
 * @see ../errors.ts (family contract のローカル実装)
 */

import { isAbsolute, normalize } from 'node:path';
import {
  DEFAULT_MAX_DOWNLOAD_SIZE_MIB,
  DEFAULT_MAX_FILE_SIZE_MIB,
  MAX_DOWNLOAD_SIZE_ENV,
  MAX_FILE_SIZE_ENV,
  MIB,
} from '../constants.js';
import {
  type FileSystemReason,
  type LawErrorCode,
  type LawServiceError,
  makeError,
  NEXT_ACTIONS,
  type NextAction,
} from '../errors.js';
import { LocationError, resolveReadPath } from '../services/locations.js';

/**
 * pdf-reader-mcp 固有の例外クラス。
 *
 * v0.6.0 以降は `familyCode` (LawErrorCode) を直接指定して投げることで、
 * `handleStructuredError()` が family code をそのまま採用する。
 * `familyCode` 未指定時は `code` (legacy 文字列) と message から推定される。
 *
 * `retryable` は持たない。値は code から決まる（`RETRYABLE`・SPEC-READER-COMMON-ERRORS-004）。
 */
export class PdfReaderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly suggestion?: string,
    public readonly familyCode?: LawErrorCode,
    public readonly nextActions?: NextAction[],
    public readonly detail?: LawServiceError['detail'],
  ) {
    super(message);
    this.name = 'PdfReaderError';
  }
}

const NO_SPLIT_TOOL = 'This server has no tool that splits a PDF.';

/**
 * 大きさをバイト数（3 桁ごとのコンマ）で書き、MiB の概数（小数 1 桁。末尾の .0 は書かない）を
 * 括弧に入れて添える（SPEC-READER-COMMON-ERRORS-009・011。#86）。
 *
 * 🔴 MiB の概数だけを書かない。上限を 837 バイト超えたファイルで、大きさも上限も `200 MiB` に
 *    なり、超えていることが文から読めなかった（0.36.0 まで）。
 */
function formatSize(bytes: number): string {
  return `${bytes.toLocaleString('en-US')} bytes (${Number((bytes / MIB).toFixed(1))} MiB)`;
}

/**
 * 大きさの上限を超えたときの例外（SPEC-READER-COMMON-ERRORS-009。#56）。
 *
 * 🔴 文に固定の「50MB」を書かない。上限は環境変数で変わる。
 * 🔴 ファイルを分割する手を案内しない。この server に分割のツールは無い。
 *
 * `example.env` の値は、大きさを MiB に直して切り上げた整数。判定は「上限より大きい」
 * なので、大きさがちょうど整数の MiB のときもその値で通る。
 */
export function fileTooLargeError(params: {
  /** 文の主語（"The file"・"The remote PDF" など） */
  subject: string;
  sizeBytes: number;
  limitBytes: number;
  envVar: string;
  /**
   * `raise_size_limit` の前に置く手（`pages` を渡せば全体を読まずに済むツールを `pages`
   * 無しで呼んだとき。SPEC-READER-COMMON-ERRORS-009）。
   */
  before?: NextAction;
  /**
   * `allowLargeFile: true` で読める大きさの天井（ローカルのファイルのとき。SPEC-READER-COMMON-ERRORS-016）。
   * 渡すと、`raise_size_limit` の前に `allow_large_file` を置き、`detail.ceilingBytes` を書く。
   * ファイルが天井を超えるときは `overCeilingError` を使う。
   */
  ceilingBytes?: number;
}): PdfReaderError {
  const { subject, sizeBytes, limitBytes, envVar, before, ceilingBytes } = params;
  const enough = Math.ceil(sizeBytes / MIB);
  // ローカルのファイルの上限は、全体を読む読みにだけ当たる（#59 の段階 5・案 C）。
  // read_url の上限は、ダウンロードした本文をメモリーに持つので、どの呼び出しにも当たる
  const scope =
    envVar === MAX_FILE_SIZE_ENV
      ? 'The limit applies only to reads that load the whole file into memory or parse every ' +
        'object: read_text, search_text, read_images and inspect_annotations called without ' +
        'pages, summarize, extract_tables, extract_structured_text, inspect_structure, ' +
        'compare_structure, and rebuilding a damaged cross-reference table. Tools that read ' +
        'only the ranges they need are not limited.'
      : 'The whole download is held in memory, so its time and memory grow with the file.';
  const allowed =
    ceilingBytes !== undefined
      ? `To read this file once without restarting, call the same tool again with allowLargeFile: true (files up to ${formatSize(ceilingBytes)}).`
      : '';
  return new PdfReaderError(
    `${subject} is ${formatSize(sizeBytes)}, over this server's limit of ${formatSize(limitBytes)}.`,
    'FILE_TOO_LARGE',
    "The limit is this server's own setting, not a limit of the PDF format (ISO 32000-2 " +
      `Annex C). To read this file this way, set the environment variable ${envVar} (in MiB) ` +
      `to ${enough} or more in the configuration that starts this server, then start the ` +
      `server again. ${scope} ${allowed ? `${allowed} ` : ''}${NO_SPLIT_TOOL}`,
    'FILE_TOO_LARGE',
    [
      ...(before ? [before] : []),
      ...(ceilingBytes !== undefined ? [NEXT_ACTIONS.allowLargeFile()] : []),
      NEXT_ACTIONS.raiseSizeLimit(envVar, enough),
    ],
    { sizeBytes, limitBytes, envVar, ...(ceilingBytes !== undefined ? { ceilingBytes } : {}) },
  );
}

/**
 * `allowLargeFile: true` でも読めない、天井を超えるファイル（SPEC-READER-COMMON-ERRORS-015）。
 * `allow_large_file`・`raise_size_limit` は案内しない（どちらでも通らない）。
 */
export function overCeilingError(params: {
  sizeBytes: number;
  limitBytes: number;
  ceilingBytes: number;
  ceilingEnvVar: string;
  /** `pages` を渡せば全体を読まずに済むツールを `pages` 無しで呼んだときの手（009） */
  before?: NextAction;
}): PdfReaderError {
  const { sizeBytes, limitBytes, ceilingBytes, ceilingEnvVar, before } = params;
  const enough = Math.ceil(sizeBytes / MIB);
  return new PdfReaderError(
    `The file is ${formatSize(sizeBytes)}, over this server's ceiling of ${formatSize(ceilingBytes)} for reads with allowLargeFile.`,
    'FILE_TOO_LARGE',
    "allowLargeFile reads a file over the size limit only up to this ceiling. The ceiling is this server's own setting, not a limit of the PDF format (ISO 32000-2 " +
      `Annex C). To read this file this way, set the environment variable ${ceilingEnvVar} (in MiB) ` +
      `to ${enough} or more in the configuration that starts this server, then start the ` +
      `server again. ${NO_SPLIT_TOOL}`,
    'FILE_TOO_LARGE',
    [...(before ? [before] : []), NEXT_ACTIONS.raiseSizeCeiling(ceilingEnvVar, enough)],
    { reason: 'OVER_CEILING', sizeBytes, limitBytes, ceilingBytes, ceilingEnvVar },
  );
}

/**
 * ファイル全体を 1 回に読める大きさの最大（Node 22 の `fs.readFile` の限界 `kIoMaxLength`）。
 * これを超えるファイルは、上限を上げても全体を読めない（SPEC-READER-COMMON-ERRORS-011）。
 */
export const MAX_WHOLE_READ_BYTES = 2_147_483_647;

/**
 * 2 GiB を超えるファイルを全体を読む読みに渡した（SPEC-READER-COMMON-ERRORS-011）。
 * 上限を上げても読めないので `raise_size_limit` を案内せず、範囲ごとに読む手を案内する。
 */
export function wholeReadTooLargeError(params: {
  sizeBytes: number;
  next: NextAction;
}): PdfReaderError {
  const { sizeBytes, next } = params;
  return new PdfReaderError(
    `The file is ${formatSize(sizeBytes)}; reads that load the whole file can take at most ` +
      `${formatSize(MAX_WHOLE_READ_BYTES)}.`,
    'FILE_TOO_LARGE',
    'This is a limit of the runtime this server runs on (one file read can be at most ' +
      `${MAX_WHOLE_READ_BYTES} bytes), not a limit of the PDF format and not a setting of this ` +
      `server, so raising ${MAX_FILE_SIZE_ENV} does not change it. Tools that read only the ` +
      'ranges they need can read this file: pass pages. ' +
      NO_SPLIT_TOOL,
    'FILE_TOO_LARGE',
    [next],
    { sizeBytes, limitBytes: MAX_WHOLE_READ_BYTES },
  );
}

/**
 * 範囲ごとに読んでいる途中でファイルが書き換わったときの文の印。描画の worker から
 * 戻る例外は `PdfReaderError` の形を保たないので、呼び出し側（`page-renderer.ts`）が
 * この印で見分けて組み直す。
 */
export const FILE_CHANGED_MARK = 'changed while it was being read';

/**
 * 読んでいる途中でファイルが書き換わった（SPEC-READER-COMMON-ERRORS-010）。
 *
 * 範囲ごとに読む口（`FileByteSource`・文字の抽出の部品へ渡す口・描画の worker）は、
 * 開いたときの大きさと更新時刻を記録し、読む前に比べる。違っていたら、前半と後半が
 * 別のファイルから読まれた答えを返さないように、ここで止める。SPEC-READER-COMMON-ERRORS-008
 * のファイルシステムのエラーと同じ形（`INVALID_ARGUMENT`・`retryable: true`）にする。
 */
export function fileChangedError(path: string, cause: string): PdfReaderError {
  return new PdfReaderError(
    `The input file "${path}" ${FILE_CHANGED_MARK}.`,
    'FILE_CHANGED',
    'Call again once nothing is writing to the file. Reading it now would mix bytes from ' +
      'before and after the change.',
    'INVALID_ARGUMENT',
    undefined,
    { reason: 'FILE_CHANGED', path, cause },
  );
}

/**
 * legacy `PdfReaderError.code` (string) を family `LawErrorCode` にマッピングする。
 * 未マッピングのものは `INTERNAL_ERROR` に倒す。
 */
function mapLegacyCodeToFamily(legacyCode: string): LawErrorCode {
  switch (legacyCode) {
    case 'MISSING_PATH':
    case 'RELATIVE_PATH':
    case 'PATH_TRAVERSAL':
    case 'INVALID_EXTENSION':
    case 'INVALID_URL':
    case 'UNSUPPORTED_PROTOCOL':
    case 'INVALID_PAGE_RANGE':
    case 'INVALID_PAGE_NUMBER':
      return 'INVALID_ARGUMENT';
    case 'FILE_TOO_LARGE':
      return 'FILE_TOO_LARGE';
    case 'FETCH_FAILED':
      return 'SOURCE_API_ERROR';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * 文書を開く部品が投げた例外を、**名前**で family code に分ける（#40）。
 *
 * 文で分けると、部品の文言が 1 つ変わるだけで INTERNAL_ERROR（= この server の
 * 落ち度）に落ちる。0.18.1 では 0 バイトのファイルで投げられる
 * `InvalidPDFException`（文は "The PDF file is empty, i.e. its size is zero bytes."）が
 * どの文の分岐にも当たらず、9 ツールが INTERNAL_ERROR を返していた。
 *
 * 名前を持たない例外（描画の部品が投げる素の Error）は、下の文の照合で分ける。
 */
function inferFamilyCodeFromName(error: Error): LawErrorCode | undefined {
  switch (error.name) {
    case 'InvalidPDFException':
      return 'INVALID_PDF';
    case 'PasswordException':
      return 'ENCRYPTED_PDF';
    default:
      return undefined;
  }
}

/**
 * `Error` インスタンスのメッセージを家族 LawErrorCode に推定マッピングする。
 * 既存 `handleError()` の文字列分岐ロジックと同等の判定を行う。
 */
function inferFamilyCodeFromMessage(message: string): LawErrorCode | undefined {
  if (message.includes('ENOENT') || message.includes('no such file')) {
    return 'DOC_NOT_FOUND';
  }
  // SPEC-READER-COMMON-ERRORS-008（#49）: 権限が無いのはサーバーの故障ではない。
  // 0.20.x は INTERNAL_ERROR にしていた。Node の例外は `code` で先に分ける
  // （`fileSystemError`）ので、ここに来るのは `code` を持たない経路だけ
  if (message.includes('EACCES') || message.includes('permission denied')) {
    return 'INVALID_ARGUMENT';
  }
  if (message.includes('Invalid PDF') || message.includes('PDF header not found')) {
    return 'INVALID_PDF';
  }
  // pdf-lib の構文解析が投げるメッセージ。ここを拾わないと、ファイルが壊れている
  // ことが INTERNAL_ERROR（= この server の落ち度）として報告される。
  // 実測: ヘッダが "%PDF-" だけの文書で "Failed to parse number (line:0 col:5 offset=5)"
  if (
    message.includes('Failed to parse') ||
    message.includes('No PDF header found') ||
    message.startsWith('Expected instance of PDF')
  ) {
    return 'INVALID_PDF';
  }
  // normativepdf / @normativepdf/recover が投げるメッセージ。条文を名指しするので、
  // 文面そのものは pdf-lib のものより役に立つ。**分類だけが付いていなかった** ——
  // 拾わないと「ファイルが条文に反している」が INTERNAL_ERROR（= この server の
  // 落ち度）として出て、hint も next_actions も付かない。
  // 実測 2026-08-31: `no %PDF- header found (§7.5.2) (at byte 0)` が
  // INTERNAL_ERROR になり、pdf-lib 版に付いていた hint と next_actions が消えた。
  if (/\(§\d/.test(message) || /\(R-[\d.]+-\d/.test(message)) {
    // 暗号は別の口へ（下の分岐より先にここへ来るので、ここで分ける）
    if (message.includes('encrypted PDF') || message.includes('§7.6')) return 'ENCRYPTED_PDF';
    return 'INVALID_PDF';
  }
  // render_page の描画の部品（PDFium）が投げる文。部品は素の Error を投げ、
  // 名前で分けられない。FPDF_GetLastError の値ごとに 1 つの文が決まっている
  // （3 = FORMAT、4 = PASSWORD、5 = SECURITY）。描画は worker で動き、
  // 例外は文だけが渡ってくる。
  if (message.includes('File not in PDF format or corrupted')) {
    return 'INVALID_PDF';
  }
  // @hyzyla/pdfium 3.x の `loadDocument` は、0 バイトのバイト列を PDFium に渡す前に
  // この文で断る（2.x は上の FORMAT の文だった）。範囲読みの入口が無い版の部品で、
  // 全体を読んで渡す経路だけがここへ来る（#59 の段階 3）。
  if (message.includes('The PDF data is empty')) {
    return 'INVALID_PDF';
  }
  if (message.includes('Unsupported security scheme')) {
    return 'ENCRYPTED_PDF';
  }
  if (message.includes('password') || message.includes('encrypted')) {
    return 'ENCRYPTED_PDF';
  }
  if (message.includes('too large') || message.includes('MAX_FILE_SIZE')) {
    return 'FILE_TOO_LARGE';
  }
  // node-fetch / undici が投げる代表的なネットワークエラー
  if (
    message.includes('ECONNREFUSED') ||
    message.includes('ENOTFOUND') ||
    message.includes('EAI_AGAIN') ||
    message.includes('getaddrinfo')
  ) {
    return 'SOURCE_UNAVAILABLE';
  }
  if (
    message.includes('TimeoutError') ||
    message.includes('AbortError') ||
    message.includes('signal is aborted') ||
    message.includes('timed out')
  ) {
    return 'SOURCE_TIMEOUT';
  }
  return undefined;
}

/**
 * legacy code から next_actions のデフォルトを生成する。
 */
function defaultNextActionsForLegacy(legacyCode: string): NextAction[] | undefined {
  switch (legacyCode) {
    case 'MISSING_PATH':
    case 'RELATIVE_PATH':
    case 'PATH_TRAVERSAL':
    case 'INVALID_EXTENSION':
      return [NEXT_ACTIONS.checkFilePath()];
    case 'INVALID_URL':
    case 'UNSUPPORTED_PROTOCOL':
      return [NEXT_ACTIONS.checkUrl()];
    case 'INVALID_PAGE_RANGE':
    case 'INVALID_PAGE_NUMBER':
      return [NEXT_ACTIONS.useGetPageCount()];
    case 'FILE_TOO_LARGE':
      return [NEXT_ACTIONS.raiseSizeLimit()];
    case 'FETCH_FAILED':
      // SOURCE_API_ERROR は retryable: false（多くは URL の誤り）。
      // 同じ URL への再試行を勧めない（SPEC-READER-COMMON-ERRORS-005）。
      return [NEXT_ACTIONS.checkUrl()];
    default:
      return undefined;
  }
}

const ERRNO_REASON: Readonly<Record<string, FileSystemReason>> = {
  EACCES: 'PERMISSION_DENIED',
  EPERM: 'PERMISSION_DENIED',
  ENOTDIR: 'NOT_A_DIRECTORY',
  EISDIR: 'IS_A_DIRECTORY',
  EROFS: 'READ_ONLY_FILESYSTEM',
  ENOSPC: 'NO_SPACE',
};

const REASON_TEXT: Readonly<Record<FileSystemReason, string>> = {
  PERMISSION_DENIED: 'permission denied',
  NOT_A_DIRECTORY: 'a part of the path is a file, not a folder',
  IS_A_DIRECTORY: 'the path is a folder',
  READ_ONLY_FILESYSTEM: 'the file system is read-only',
  NO_SPACE: 'no space left on the device',
  FILESYSTEM_ERROR: 'the file system refused the read',
};

/**
 * 入力を読めないファイルシステムのエラー（SPEC-READER-COMMON-ERRORS-008。#49）。
 *
 * family の決定（2026-11-06）: 入力を読めない・出力を書けないは `INVALID_ARGUMENT`
 * （`retryable: true`）にし、`detail.cause` に元の文を入れる。共通のコードは足さない。
 * `ENOENT` は従来どおり `DOC_NOT_FOUND`（ここでは扱わず、下の推定に任せる）。
 */
function fileSystemError(error: unknown): LawServiceError | null {
  if (!(error instanceof Error)) return null;
  const errno = (error as { code?: unknown }).code;
  if (typeof errno !== 'string' || !(errno in ERRNO_REASON)) return null;
  const reason = ERRNO_REASON[errno];
  const rawPath = (error as { path?: unknown }).path;
  const path = typeof rawPath === 'string' ? rawPath : undefined;
  return makeError(
    'INVALID_ARGUMENT',
    `Cannot read the input file${path ? ` "${path}"` : ''}: ${REASON_TEXT[reason]} (${errno})`,
    {
      hint: 'Check that this server is allowed to read the file, or pass a path it can read.',
      detail: { reason, ...(path ? { path } : {}), cause: error.message },
    },
  );
}

/**
 * unknown を構造化エラー (`LawServiceError`) に正規化する。
 *
 * - `PdfReaderError` の場合は `familyCode` 優先で family code を採用
 * - 通常の `Error` はメッセージから推定マッピング
 * - それ以外は `INTERNAL_ERROR`
 */
export function handleStructuredError(error: unknown): LawServiceError {
  // 読める場所の規則（0.35.0）。detail のキーは family の書き方（camelCase）だけで書く（0.37.0。SPEC-READER-COMMON-ERRORS-013）
  if (error instanceof LocationError) {
    const d = error.detail as {
      argument?: string;
      path?: string;
      inputDirs?: string[];
      outputDir?: string;
      candidates?: string[];
      configPath?: string;
    };
    return makeError(error.code, error.message, {
      hint: error.hint,
      detail: {
        reason: error.reason as NonNullable<LawServiceError['detail']>['reason'],
        ...(d.argument !== undefined ? { argument: d.argument } : {}),
        ...(d.path !== undefined ? { path: d.path } : {}),
        ...(d.inputDirs !== undefined ? { inputDirs: d.inputDirs } : {}),
        ...(d.outputDir !== undefined ? { outputDir: d.outputDir } : {}),
        ...(d.candidates !== undefined ? { candidates: d.candidates } : {}),
        ...(d.configPath !== undefined ? { configPath: d.configPath } : {}),
      },
    });
  }
  // PdfReaderError: 既知の構造を最大限活用する
  if (error instanceof PdfReaderError) {
    const code = error.familyCode ?? mapLegacyCodeToFamily(error.code);
    const next_actions = error.nextActions ?? defaultNextActionsForLegacy(error.code);
    return makeError(code, error.message, {
      hint: error.suggestion,
      next_actions,
      detail: error.detail ?? { cause: `PdfReaderError(${error.code})` },
    });
  }

  // Node のファイルシステムの例外: 文面ではなく `code`（errno の名前）で分ける
  const fsError = fileSystemError(error);
  if (fsError) return fsError;

  // 通常の Error: メッセージから推定
  if (error instanceof Error) {
    const inferred = inferFamilyCodeFromName(error) ?? inferFamilyCodeFromMessage(error.message);
    if (inferred) {
      // 推定できた場合: 適切なヒント / next_actions を付与
      return buildInferredError(inferred, error.message, error);
    }
    // 推定できなかった場合は INTERNAL_ERROR
    return makeError('INTERNAL_ERROR', error.message, {
      detail: { cause: error.name },
    });
  }

  // Error 派生でもない: 文字列化して INTERNAL_ERROR
  return makeError('INTERNAL_ERROR', `An unexpected error occurred: ${String(error)}`);
}

/**
 * `INVALID_PDF` の hint。**文書についての所見であって、この server の故障ではない**
 * ことを書く（pdf-agent-stack docs/specs/06 §2.3。SPEC-READER-COMMON-ERRORS-003）。
 * 受け側はこれを「未実施」に入れない。
 */
export const INVALID_PDF_HINT =
  'The file breaks a structural rule of ISO 32000 (for example, it does not begin with ' +
  '%PDF- (§7.5.2), or it does not end with startxref and %%EOF (§7.5.5)), so it cannot be ' +
  'read as written. This is a finding about the file, not a failure of this server.';

/**
 * 鍵を導けない暗号化文書の hint（SPEC-READER-COMMON-ERRORS-006）。
 *
 * 🔴 reader で取れない手を案内しない。reader のツールは password を受け取らない。
 * 🔴 「暗号化をサポートしていない」とも書かない。空の利用者パスワードの文書は
 * 復号して読んでいる。読めないのは鍵が導けなかったからである。
 */
export const ENCRYPTED_PDF_HINT =
  'The file encryption key could not be derived from the empty user password ' +
  '(ISO 32000-2 §7.6.4.3.2), so no indirect object in the file could be read — not even ' +
  'the page count. pdf-reader-mcp does not take a password. To read this document, ' +
  'decrypt it with a tool that has the password and pass the decrypted file. ' +
  "(pdf-verify-mcp's verify_signatures, validate_conformance and evaluate_policy accept " +
  'a password, but they verify the document; they do not extract its content.)';

/**
 * 推定 family code に応じたヒント / next_actions を組み立てる。
 */
function buildInferredError(
  code: LawErrorCode,
  rawMessage: string,
  original: Error,
): LawServiceError {
  switch (code) {
    case 'DOC_NOT_FOUND':
      return makeError(code, 'File not found.', {
        hint: 'Check that the path is correct and that the file exists.',
        next_actions: [NEXT_ACTIONS.checkFilePath()],
        detail: { cause: original.message },
      });
    case 'INVALID_ARGUMENT':
      // `code` を持たない権限のエラー（文面だけで分かるもの）
      return makeError(code, 'Cannot read the input file: permission denied.', {
        hint: 'Check that this server is allowed to read the file, or pass a path it can read.',
        detail: { reason: 'PERMISSION_DENIED', cause: original.message },
      });
    case 'INTERNAL_ERROR':
      return makeError(code, rawMessage, { detail: { cause: original.name } });
    case 'INVALID_PDF':
      return makeError(code, 'The file does not appear to be a valid PDF.', {
        hint: INVALID_PDF_HINT,
        next_actions: [NEXT_ACTIONS.useInspectStructure()],
        // 🔴 条文を名指しする文面はここに載せる。`original.name`（"ParseError"）に
        // 畳むと、どの条文に反しているのか・ファイルのどこなのかが消える。
        detail: { cause: original.message },
      });
    case 'ENCRYPTED_PDF':
      // 🔴 「暗号化 PDF をサポートしていません」とは書かない。読めないのは
      // **鍵が導けなかったから**であって、この server が暗号化を扱えないからではない。
      // 利用者パスワードが空の文書は復号して読んでいる。
      return makeError(
        code,
        'This PDF is encrypted and its key could not be derived, so it could not be read.',
        {
          // 🔴 2026-08-31（S3）に文面を直した。それまでは「構造の観測は、
          // 暗号化されていない範囲について続けています」と書いていたが、
          // 続いていない —— 鍵が導けないと間接オブジェクトを 1 つも読めないので
          // （ADR-0008）、ページ数も分からない。読めていないことを
          // 「続けています」と書くのは、観測していないことに観測の顔をさせる。
          // 🔴 2026-11-05（#43・F-07）に文面を直した。それまでは「利用者パスワードが
          // 必要です」と書いていたが、reader のツールに password 引数は無い。
          // reader で取れない手を案内しない。
          hint: ENCRYPTED_PDF_HINT,
          detail: { cause: original.message },
        },
      );
    case 'FILE_TOO_LARGE':
      // 文の照合でここへ来る例外は、大きさも上限も持たない。数字を書かない
      return makeError(code, 'The file is over a size limit of this server.', {
        hint:
          `The limit of a local file is set with ${MAX_FILE_SIZE_ENV} ` +
          `(in MiB, default ${DEFAULT_MAX_FILE_SIZE_MIB}) and the limit of a read_url ` +
          `download with ${MAX_DOWNLOAD_SIZE_ENV} (in MiB, default ` +
          `${DEFAULT_MAX_DOWNLOAD_SIZE_MIB}). ${NO_SPLIT_TOOL}`,
        next_actions: [NEXT_ACTIONS.raiseSizeLimit()],
        detail: { cause: original.message },
      });
    case 'SOURCE_UNAVAILABLE':
      return makeError(code, 'Failed to reach the remote host.', {
        hint: 'The host did not answer, or its name could not be resolved.',
        next_actions: [NEXT_ACTIONS.checkUrl(), NEXT_ACTIONS.retryLater()],
        detail: { cause: original.message },
      });
    case 'SOURCE_TIMEOUT':
      return makeError(code, 'Request to remote PDF timed out.', {
        hint: 'The network is slow, or the remote server did not respond in time.',
        next_actions: [NEXT_ACTIONS.retryLater()],
        detail: { cause: original.message },
      });
    default:
      return makeError(code, rawMessage, { detail: { cause: original.message } });
  }
}

/**
 * `LawServiceError` を旧 `handleError()` 互換の人間可読文字列に整形する。
 *
 * 既存呼び出し側 (`handleError()`) のため後方互換に提供。
 */
export function formatStructuredErrorForHumans(err: LawServiceError): string {
  let msg = `Error: ${err.error}`;
  if (err.hint) {
    msg += `\n\nSuggestion: ${err.hint}`;
  }
  return msg;
}

/**
 * @deprecated v0.6.0 で構造化エラーが導入されました。
 * 新規 tool では `handleStructuredError()` を直接使用し、
 * `JSON.stringify(err, null, 2)` を `content.text` に入れる形で利用してください。
 *
 * 後方互換のため、本関数は引き続き人間可読な文字列を返します。
 * 内部では `handleStructuredError()` を呼んでから整形しています。
 */
export function handleError(error: unknown): string {
  return formatStructuredErrorForHumans(handleStructuredError(error));
}

/**
 * Validate that a file path points to a PDF.
 *
 * Security checks:
 * - Path must be non-empty
 * - Path must be absolute (prevents relative path traversal)
 * - Path must not contain `..` segments after normalization
 * - Path must have a `.pdf` extension
 */
export function validatePdfPath(filePath: string, argument = 'filePath'): void {
  if (!filePath) {
    throw new PdfReaderError(
      'File path is required.',
      'MISSING_PATH',
      'Provide a valid file path to a PDF document.',
    );
  }

  if (!isAbsolute(filePath)) {
    throw new PdfReaderError(
      'File path must be absolute.',
      'RELATIVE_PATH',
      'Provide an absolute file path (e.g., /home/user/document.pdf).',
    );
  }

  const normalized = normalize(filePath);
  if (normalized.includes('..')) {
    throw new PdfReaderError(
      'Path traversal is not allowed.',
      'PATH_TRAVERSAL',
      'Provide a direct absolute path without ".." segments.',
    );
  }

  if (!normalized.toLowerCase().endsWith('.pdf')) {
    throw new PdfReaderError(
      `Expected a .pdf file, got: ${filePath}`,
      'INVALID_EXTENSION',
      'Ensure the file has a .pdf extension.',
    );
  }

  // 読める場所（入力の置き場所と出力先）の外は、ファイルを開く前に（有無も確かめずに）断る（0.35.0）。
  // 相対パスはツールの入口（tools/index.ts の resolvingPaths）で絶対パスに直してある
  resolveReadPath(argument, filePath);
}
