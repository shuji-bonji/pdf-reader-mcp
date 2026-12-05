/**
 * ファイル全体を読むツールが、ほかの読みを始める前に大きさを確かめる
 * （SPEC-READER-COMMON-ERRORS-009・011。#59 の段階 5・案 C）。
 *
 * `read_text`・`search_text`（`pages` 無し）と `summarize` は、全体を読む読みと、範囲だけを
 * 読む読み（抽出可能性の観測など）を別々に走らせ、片方だけが失敗したときは射程に
 * `NOT DONE` と書いて成功の応答にする。大きさで全体を読めないことをその形で返すと、
 * 断ったことが成功の応答に埋もれる。ここで先に確かめ、エラーの応答にする。
 */
import { handleStructuredError, validatePdfPath } from '../utils/error-handler.js';
import { assertWholeReadAllowed, getFileSize } from '../utils/pdf-helpers.js';

export interface RefusedResult {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  isError: true;
}

/** 全体を読めない大きさなら、エラーの応答を返す。読めるなら `null`。 */
export async function refuseIfWholeReadTooLarge(filePath: string): Promise<RefusedResult | null> {
  try {
    validatePdfPath(filePath);
    assertWholeReadAllowed(filePath, await getFileSize(filePath));
    return null;
  } catch (error) {
    return {
      content: [{ type: 'text', text: JSON.stringify(handleStructuredError(error), null, 2) }],
      isError: true,
    };
  }
}
