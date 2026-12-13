/**
 * houki-hub family-compatible 構造化エラー応答 — pdf-reader-mcp 独自実装
 *
 * 設計指針:
 * - houki-hub family の error contract に準拠 (`code` 文字列を共有)
 * - 共通パッケージ依存を持たず独立実装 (pdf-reader-mcp は汎用 PDF ツールであり、
 *   houki-abbreviations 等の家族専用パッケージへ依存させない)
 * - houki-egov-mcp / houki-nta-mcp の `src/errors.ts` をリファレンスとし、
 *   PDF 固有のコード (INVALID_PDF / ENCRYPTED_PDF 等) を追加
 *
 * family contract 仕様:
 * @see https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-CODES.md
 * @see https://github.com/shuji-bonji/houki-research-skill/blob/main/docs/ERROR-HANDLING.md
 */

/**
 * family 共通エラーコード — pdf-reader-mcp で使用する部分集合 + PDF 固有拡張。
 *
 * - 引数・入力 (クライアント側責任): `INVALID_ARGUMENT`
 * - リソース未発見: `DOC_NOT_FOUND`
 * - PDF コンテンツ: `INVALID_PDF` / `ENCRYPTED_PDF` / `UNSUPPORTED_PDF_FEATURE`
 * - 外部ソース由来: `SOURCE_API_ERROR` / `SOURCE_TIMEOUT` / `SOURCE_UNAVAILABLE`
 * - PDF 固有: `FILE_TOO_LARGE`（大きさの上限を超えた。上限は環境変数で変えられる）
 * - reader 固有: `RENDERER_NOT_AVAILABLE`（render_page の描画の部品が読み込めない）
 * - reader 固有: `RENDERER_LIMIT_EXCEEDED`（render_page の描画の部品が扱えない大きさのファイル。
 *   4 GiB 以上。部品のファイルの位置が 32 ビット。SPEC-READER-RENDER-PAGE-004）
 * - システム: `INTERNAL_ERROR`
 *
 * 共通語彙と同じ意味の別名を作らない（pdf-agent-stack docs/specs/06 §2.3）。
 */
export type LawErrorCode =
  // 引数・入力 (クライアント責任)
  | 'INVALID_ARGUMENT'
  // リソース未発見
  | 'DOC_NOT_FOUND'
  // PDF コンテンツ
  | 'INVALID_PDF'
  | 'ENCRYPTED_PDF'
  | 'UNSUPPORTED_PDF_FEATURE'
  // 外部ソース由来 (url-fetcher)
  | 'SOURCE_API_ERROR'
  | 'SOURCE_TIMEOUT'
  | 'SOURCE_UNAVAILABLE'
  // pdf-reader-mcp 固有
  | 'FILE_TOO_LARGE'
  | 'RENDERER_NOT_AVAILABLE'
  | 'RENDERER_LIMIT_EXCEEDED'
  // システム
  | 'INTERNAL_ERROR';

/**
 * 次に取るべきアクションの提案。
 * LLM がこれを読んで自律的に次のツールを呼ぶことを想定。
 */
export interface NextAction {
  /** 推奨アクション (tool 名 or 自然言語) */
  action: string;
  /** どんなときに有効か */
  reason: string;
  /** 具体的な引数例 (任意) */
  example?: Record<string, unknown>;
}

/**
 * family-compatible 共通エラー応答。
 */
export interface LawServiceError {
  /** 1文の人間可読メッセージ (LLM もここを読む) */
  error: string;
  /** プログラム判定用の安定したコード */
  code: LawErrorCode;
  /** 追加情報 (任意) */
  hint?: string;
  /** LLM が次に呼ぶべき tool / 取るべき手段の候補 */
  next_actions?: NextAction[];
  /**
   * 引数・フラグ・環境を変えれば、同じ文書についての同じ読み取りが成功しうるか。
   * 値は `code` ごとに 1 つ（`RETRYABLE`）。SPEC-READER-COMMON-ERRORS-004
   */
  retryable: boolean;
  /** 元のエラー詳細 (debug 用) */
  detail?: {
    status?: number;
    url?: string;
    cause?: string;
    /**
     * ファイルシステムのエラーの理由（SPEC-READER-COMMON-ERRORS-008。pdf-writer-mcp と同じ値）と、
     * 読んでいる途中でファイルが書き換わったこと（`FILE_CHANGED`。SPEC-READER-COMMON-ERRORS-010。
     * reader が足した値で、pdf-writer-mcp の語彙には無い）
     */
    reason?:
      | FileSystemReason
      | 'FILE_CHANGED'
      | 'DESTINATION_NOT_PUBLIC'
      | 'OUTSIDE_LOCATIONS'
      | 'LOCATIONS_NOT_SET'
      | 'AMBIGUOUS_PATH'
      | 'NOT_FOUND_IN_LOCATIONS';
    /** 読める場所の規則で断った引数の名前（0.35.0。`file_path`・`file_path_1`・`file_path_2`） */
    argument?: string;
    /** 入力の置き場所（`PDF_INPUT_DIRS`・`inputDirs`。実際のパス。0.35.0。名前は 0.36.1 から） */
    inputDirs?: string[];
    /** 出力先（`PDF_OUTPUT_DIR`・`outputDir`。実際のパス。0.35.0。名前は 0.36.1 から） */
    outputDir?: string;
    /** 相対パスが 2 か所以上で見つかったときの候補（絶対パス。0.35.0） */
    candidates?: string[];
    /** 見に行った設定ファイル（0.35.0。設定が無いときだけ。名前は 0.36.1 から） */
    configPath?: string;
    /** 読めなかったパス */
    path?: string;
    /** 上限を超えたファイルの大きさ（SPEC-READER-COMMON-ERRORS-009。名前は 0.36.1 から） */
    sizeBytes?: number;
    /** そのときの上限 */
    limitBytes?: number;
    /** その上限（または接続を許すホスト）を変える環境変数の名前 */
    envVar?: string;
    /** `read_url` が接続を断ったホスト（SPEC-READER-READ-URL-001〜003）。解決したアドレスは書かない */
    host?: string;
    /** 転送先で断ったときの、最初の URL のホスト（SPEC-READER-READ-URL-003） */
    redirectedFrom?: string;
    /**
     * 旧名（0.36.0 まで）。移行の版（0.36.x）のあいだ、上の camelCase の項目と同じ値で返す
     * （SPEC-READER-COMMON-ERRORS-012）。書くのは {@link withLegacyDetailNames} だけ。
     */
    input_dirs?: string[];
    output_dir?: string;
    config_path?: string;
    size_bytes?: number;
    limit_bytes?: number;
    env_var?: string;
    redirected_from?: string;
  };
}

/**
 * ファイルシステムのエラーの細かい理由（SPEC-READER-COMMON-ERRORS-008）。
 * 🔴 pdf-writer-mcp の出力側（#10・F-23）と同じ値を使う。family で値をそろえる。
 */
export type FileSystemReason =
  | 'PERMISSION_DENIED'
  | 'NOT_A_DIRECTORY'
  | 'IS_A_DIRECTORY'
  | 'READ_ONLY_FILESYSTEM'
  | 'NO_SPACE'
  | 'FILESYSTEM_ERROR';

/**
 * `retryable` の値。**code ごとに 1 つ**で、エラーを作る箇所では選ばせない
 * （同じ code に 2 つの値があると、受け側は code で分岐できない）。
 *
 * 決め方は verify 0.33.0 と同じ「同じ文書についての同じ読み取りが成功しうるか」。
 * - `DOC_NOT_FOUND` は false（verify と §2.3 の例に合わせた。2026-11-05 決定）
 * - `ENCRYPTED_PDF` は false（reader には password 引数が無い。verify は true）
 * - `SOURCE_API_ERROR` は false（HTTP の失敗の多くは URL の誤り。2026-11-05 決定）
 * - `FILE_TOO_LARGE` は true（#56。上限を環境変数で変えられる。verify・writer は
 *   変える手段が無いので false のまま）
 * - `RENDERER_LIMIT_EXCEEDED` は false（大きさの上限を上げても、描画の部品が扱える
 *   大きさは変わらない。#59 の段階 3）
 *
 * `Record` なので、code を足して値を書き忘れると型検査で落ちる。
 * SPEC-READER-COMMON-ERRORS-004
 */
export const RETRYABLE: Readonly<Record<LawErrorCode, boolean>> = {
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

/**
 * エラーレスポンスを構築するヘルパー。
 * 必須フィールド (error, code, retryable) と任意フィールドを安全に組み立てる。
 * `retryable` は `RETRYABLE` から引く。
 */
export function makeError(
  code: LawErrorCode,
  message: string,
  options: {
    hint?: string;
    next_actions?: NextAction[];
    detail?: LawServiceError['detail'];
  } = {},
): LawServiceError {
  const err: LawServiceError = { error: message, code, retryable: RETRYABLE[code] };
  if (options.hint) err.hint = options.hint;
  if (options.next_actions && options.next_actions.length > 0) {
    err.next_actions = options.next_actions;
  }
  if (options.detail) err.detail = withLegacyDetailNames(options.detail);
  return err;
}

/** 0.36.1 で名前を変えた `detail` の項目（新しい名前 → 旧名）。 */
const LEGACY_DETAIL_NAMES = [
  ['inputDirs', 'input_dirs'],
  ['outputDir', 'output_dir'],
  ['configPath', 'config_path'],
  ['sizeBytes', 'size_bytes'],
  ['limitBytes', 'limit_bytes'],
  ['envVar', 'env_var'],
  ['redirectedFrom', 'redirected_from'],
] as const;

/**
 * `detail` の camelCase の項目を、旧名（snake_case）でも同じ値で持たせる
 * （SPEC-READER-COMMON-ERRORS-012。移行の版 0.36.x のあいだだけ。0.37.0 で外す）。
 *
 * 🔴 エラーの本文を組む関数（{@link makeError}）の 1 か所だけで呼ぶ。投げる側は新しい名前
 *    だけを書く。旧名を投げる側に書くと、片方だけ直して値がずれる。
 */
export function withLegacyDetailNames(
  detail: NonNullable<LawServiceError['detail']>,
): NonNullable<LawServiceError['detail']> {
  const out: Record<string, unknown> = { ...detail };
  for (const [name, legacy] of LEGACY_DETAIL_NAMES) {
    if (out[name] !== undefined && out[legacy] === undefined) out[legacy] = out[name];
  }
  return out as NonNullable<LawServiceError['detail']>;
}

/** オブジェクトが LawServiceError かどうかの type guard */
export function isLawServiceError(value: unknown): value is LawServiceError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    'code' in value &&
    typeof (value as { error: unknown }).error === 'string' &&
    typeof (value as { code: unknown }).code === 'string'
  );
}

/**
 * よく使う next_actions のプリセット。
 * pdf-reader-mcp 固有の tool 名を含む。
 *
 * 🔴 `action` と `example` は受け側の Skill が分岐と再試行に使う。値を変えない
 * （SPEC-READER-COMMON-ERRORS-005）。`reason` は英語で書く（§2.3・F-10）。
 */
export const NEXT_ACTIONS = {
  checkFilePath: (filePath?: string): NextAction => ({
    action: 'verify_file_path',
    reason: 'Check that the file path is correct and absolute, and that the file exists.',
    example: filePath ? { file_path: filePath } : undefined,
  }),
  useGetPageCount: (filePath?: string): NextAction => ({
    action: 'get_page_count',
    reason: 'Check the total page count, then pass pages within it.',
    example: filePath ? { file_path: filePath } : undefined,
  }),
  useInspectStructure: (filePath?: string): NextAction => ({
    action: 'inspect_structure',
    reason:
      'Look at the catalog and the page tree to see where the file stops following the specification.',
    example: filePath ? { file_path: filePath } : undefined,
  }),
  /**
   * 🔴 0.23.x までは `split_pdf` を案内していたが、この server に分割のツールは無い（#56）。
   * この server に無いツールの名前を `action` に書かない（SPEC-READER-COMMON-ERRORS-005）。
   */
  raiseSizeLimit: (envVar?: string, mib?: number): NextAction => ({
    action: 'raise_size_limit',
    reason: envVar
      ? `Set the environment variable ${envVar} (in MiB) in the configuration that starts this server, then start the server again.`
      : 'Raise the size limit of this server with its environment variables, then start the server again.',
    example: envVar && mib !== undefined ? { env: { [envVar]: String(mib) } } : undefined,
  }),
  /**
   * `pages` を渡せば全体を読まずに済むツールを、`pages` 無しで呼んで断ったときの手
   * （SPEC-READER-COMMON-ERRORS-009・011）。`action` はツールの名前（005 の一覧の外の値は使わない）。
   */
  passPages: (tool: string, filePath: string, extra: Record<string, unknown> = {}): NextAction => ({
    action: tool,
    reason:
      'Pass pages to read only those pages. Reading only the ranges they need is not limited by the size of the file.',
    example: { file_path: filePath, pages: '1', ...extra },
  }),
  retryLater: (): NextAction => ({
    action: 'retry_later',
    reason: 'This may be a temporary network failure. Try again in 30 seconds to a few minutes.',
  }),
  checkUrl: (url?: string): NextAction => ({
    action: 'verify_url',
    reason: 'Check that the URL is correct, uses HTTP or HTTPS, and points to a PDF.',
    example: url ? { url } : undefined,
  }),
} as const;
