/**
 * pdf-reader-mcp shared constants
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const packageJson = require('../package.json') as { version: string };

/** Maximum response size in characters */
export const CHARACTER_LIMIT = 25_000;

/** 1 MiB in bytes. The size limits below are written in this unit. */
export const MIB = 1024 * 1024;

/**
 * Default size limit, in MiB, of a local file (SPEC-READER-COMMON-ERRORS-009).
 *
 * 0.26.1 までは 50。#59 の段階 2a・2b・3 で要る範囲だけを読むツールが増え、
 * 全体を読むツールでもファイルの大きさの約 1.2〜2.2 倍（800 MiB の詰め物）に
 * 収まると測ったので 200 にした（change raise-default-file-size-limit）。
 */
export const DEFAULT_MAX_FILE_SIZE_MIB = 200;

/**
 * Default size limit, in MiB, of a `read_url` download.
 * ダウンロードする大きさは取得先しだいで決まるので、ローカルの既定とは分けて 50 のまま。
 */
export const DEFAULT_MAX_DOWNLOAD_SIZE_MIB = 50;

/** Raises or lowers the size limit of a local PDF file. Unit: MiB. */
export const MAX_FILE_SIZE_ENV = 'PDF_READER_MAX_FILE_SIZE_MB';

/**
 * Default ceiling, in MiB, of a local file read with `allowLargeFile: true`
 * (SPEC-READER-COMMON-ERRORS-015。pdf-agent-stack#74 で 2026-12-14 に 1 GiB と決めた)。
 */
export const DEFAULT_MAX_FILE_SIZE_CEILING_MIB = 1024;

/** Raises or lowers the ceiling of a local PDF file read with `allowLargeFile: true`. Unit: MiB. */
export const MAX_FILE_SIZE_CEILING_ENV = 'PDF_READER_MAX_FILE_SIZE_CEILING_MB';

/** Raises or lowers the size limit of a `read_url` download. Unit: MiB. */
export const MAX_DOWNLOAD_SIZE_ENV = 'PDF_READER_MAX_DOWNLOAD_SIZE_MB';

/**
 * 環境変数から、大きさの上限（バイト）を求める（SPEC-READER-COMMON-ERRORS-009）。
 *
 * - 単位は MiB。小数を受け取り、バイトに直すときに切り捨てる
 * - 設定が無い・正の数でない（数でない・0・負の数・空）ときは既定（`defaultMib`）
 * - 呼び出しのたびに読む。受入テストが同じプロセスの中で値を変えられるようにするため
 *   （利用者から見ると、サーバーを起動する設定を変えて起動し直すことになる）
 *
 * 🔴 上限はこの server が決めた値で、PDF の形式の制限ではない
 * （ISO 32000-2 Annex C の C.1・C.4）。
 */
function sizeLimitFromEnv(name: string, defaultMib: number): number {
  const raw = process.env[name];
  const mib = raw === undefined || raw.trim() === '' ? Number.NaN : Number(raw);
  const effective = Number.isFinite(mib) && mib > 0 ? mib : defaultMib;
  return Math.floor(effective * MIB);
}

/** Size limit, in bytes, of a local PDF file (`PDF_READER_MAX_FILE_SIZE_MB`). */
export function maxFileSizeBytes(): number {
  return sizeLimitFromEnv(MAX_FILE_SIZE_ENV, DEFAULT_MAX_FILE_SIZE_MIB);
}

/**
 * Ceiling, in bytes, of a local PDF file read with `allowLargeFile: true`
 * (`PDF_READER_MAX_FILE_SIZE_CEILING_MB`, SPEC-READER-COMMON-ERRORS-015).
 * 基準（`maxFileSizeBytes`）より小さい値のときは、基準を天井とする。
 */
export function fileSizeCeilingBytes(): number {
  return Math.max(
    maxFileSizeBytes(),
    sizeLimitFromEnv(MAX_FILE_SIZE_CEILING_ENV, DEFAULT_MAX_FILE_SIZE_CEILING_MIB),
  );
}

/** Size limit, in bytes, of a `read_url` download (`PDF_READER_MAX_DOWNLOAD_SIZE_MB`). */
export function maxDownloadSizeBytes(): number {
  return sizeLimitFromEnv(MAX_DOWNLOAD_SIZE_ENV, DEFAULT_MAX_DOWNLOAD_SIZE_MIB);
}

/** Default page limit for text extraction */
export const DEFAULT_PAGE_LIMIT = 50;

/**
 * Ceiling on the ENCODED image bytes one `read_images` response may carry (#22).
 *
 * A 200 dpi A4 scan decodes to 1654×2339×3 = 11.6 MB of pixels, which is ~15.5 MB
 * once base64'd — a single image can therefore exceed anything a client will
 * accept. `read_text` has had a character limit since the beginning; images had
 * none, which is the asymmetry this closes. Images beyond the budget are named
 * and omitted rather than silently dropped.
 */
export const MAX_IMAGE_RESPONSE_BYTES = 4 * 1024 * 1024;

/**
 * Ceiling on the pixels of a single image this server will re-encode.
 *
 * The encoders are plain JavaScript. Above this size the cost is measured in
 * seconds, and a caller who wants such an image should say what size they want
 * it at (`maxWidth` / `maxHeight`) rather than wait for the full one.
 */
export const MAX_IMAGE_PIXELS = 40_000_000;

/** Default JPEG quality for `read_images` when `format: "jpeg"` is asked for. */
export const DEFAULT_IMAGE_QUALITY = 80;

/** Maximum number of search results to return */
export const MAX_SEARCH_RESULTS = 100;

/** Default context characters around search matches */
export const DEFAULT_SEARCH_CONTEXT = 80;

/** Server info */
export const SERVER_NAME = 'pdf-reader-mcp';

/** Sourced from package.json so it cannot drift out of sync on release. */
export const SERVER_VERSION = packageJson.version;

/**
 * Default concurrency cap for remote PDF fetches (`read_url`).
 * Can be overridden with the `PDF_READER_CONCURRENCY` environment variable.
 *
 * 同一プロセス内で複数の `read_url` 呼び出しが並列に走った場合、
 * 同時 fetch 数をこの値に制限することでリモートホストへの過剰負荷と
 * レート制限の発火を防ぐ。
 */
export const DEFAULT_FETCH_CONCURRENCY = 4;

/** 環境変数で上書きされた fetch 同時実行数（無効値ならデフォルト） */
export const FETCH_CONCURRENCY =
  Number.parseInt(process.env.PDF_READER_CONCURRENCY ?? '', 10) || DEFAULT_FETCH_CONCURRENCY;

/** Response format enum */
export enum ResponseFormat {
  MARKDOWN = 'markdown',
  JSON = 'json',
}

/**
 * `inspect_struct_parents` が返す例の件数の上限（SPEC-READER-INSPECT-STRUCT-PARENTS-002）。
 * 鍵が親ツリーに無いオブジェクトは 1 万個を超えることがある（S1000D Issue 4.2 の出力で 12,906 個）。
 * 数は全部を数え、例だけを先頭から切る。
 */
export const STRUCT_PARENTS_EXAMPLE_LIMIT = 10;

/** `inspect_struct_parents` が返す、親ツリーの条文に合わない箇所の記録の件数の上限。 */
export const STRUCT_PARENTS_ANOMALY_LIMIT = 20;

/**
 * `pages` を渡した `read_text`・`search_text` が、`/ActualText` の対応表を親ツリーから作る
 * ページ数の上限（SPEC-READER-ACTUAL-TEXT-003 の 5）。これを超える範囲は構造木を全体にわたって歩く。
 * 2026-12-13 の測定（S1000D Issue 4.2、3,407 ページ）で、100 ページでは親ツリーから引くほうが
 * 速く（114 ミリ秒、全体の走査は 1,264 ミリ秒）、全ページでは遅かった（2,909 ミリ秒）。
 */
export const ACTUAL_TEXT_PARENT_TREE_PAGE_LIMIT = 100;
