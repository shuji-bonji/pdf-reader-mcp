/**
 * `initialize` の応答としてクライアントへ返す説明（family 規約: PDFfamily specs/06）。
 *
 * **reader の出力は「観測」であって「判定」ではない。** ツール説明にも書いてあるが、
 * `instructions` はクライアントのシステムコンテキストに直接載るため、ツールを 1 つも
 * 呼ばないうちに読まれる — 射程を伝える位置としてはここが最も早い。
 * 先例は pdf-spec-mcp v0.4.5（Issue #13）。
 *
 * ホストは先頭 2,033 文字で切ることがある（Grok Build 1.0.104 の実測。pdf-agent-stack#66）。
 * 守らせたい規則は先頭の箇条書きに置き、未設定の案内（locationsNotice）が前に付いても
 * 2,033 文字に収まるようにする。`tests/tier1/instructions.test.ts` が確かめる。
 */
import { SERVER_NAME, SERVER_VERSION } from './constants.js';

export const INSTRUCTIONS = `${SERVER_NAME} v${SERVER_VERSION}. Compare with \`npm view @shuji-bonji/pdf-reader-mcp version\` when freshness matters.

This server OBSERVES what is inside a PDF. It does not judge whether it is correct. Treat every result as evidence, never as a verdict; where it and a pdf-verify-mcp verdict disagree, the verdict wins.

Rules for reading results:
  - null means "not read", never zero, false or "". "Not read" and "read and found nothing" are different answers; scope says which readings were done.
  - An empty extraction is never on its own evidence that a page has no text. textExtractability says why, per page (extracted / no_text_layer / not_extractable / not_observed). render_page rasterises a page so a vision model can read it. No OCR here.
  - Signatures are read as structure only. Cryptographic validity is pdf-verify-mcp's answer.
  - No conformance pass/fail (PDF/UA, PDF/A) here: that is pdf-verify-mcp.
  - Paths: only inside the folders the user set at server start (PDF_INPUT_DIRS / PDF_OUTPUT_DIR, or the config file). OUTSIDE_LOCATIONS: ask the user, do not look for another path. detail.candidates: pass one of them.
  - Errors: branch on code, not on the error text.
  - Every tool is read-only. read_url returns text only and saves nothing; download the file first to use the other tools on it.

After a tagged PDF has been edited, call inspect_struct_parents: inspect_tags walks the tree from the top, so its counts do not change when parent-tree entries are lost.

locate_objects, and extract_structured_text with includeBbox, return rectangles in the form pdf-writer-mcp add_annotation takes. Every rectangle names its basis: a measurement and a rectangle the file merely declares are not the same claim.

For what the specification requires, ask pdf-spec-mcp. This server never quotes ISO clauses.`;
