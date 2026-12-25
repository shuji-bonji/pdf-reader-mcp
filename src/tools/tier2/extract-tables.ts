/**
 * extract_tables - Tagged PDF Table → Markdown extraction.
 *
 * Walks the structure tree (Tagged PDF only) and emits every `<Table>`
 * subtree as a Markdown table or a JSON object. Designed for documents
 * such as 国税庁 新旧対照表 / 帳票, where pure reading-order extraction
 * collapses two-column tables into ambiguous text.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type ExtractTablesInput, ExtractTablesSchema } from '../../schemas/tier2.js';
import {
  fileNotesOf,
  markdownWithFileNotes,
  withFileNotes,
} from '../../services/recover-service.js';
import { extractTables } from '../../services/struct-tree-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatTablesMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  pagesHint,
  pagesMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';
import { refuseIfWholeReadTooLarge } from '../whole-read-guard.js';

export function registerExtractTables(server: McpServer): void {
  server.registerTool(
    'extract_tables',
    {
      title: 'Extract Tables (Tagged PDF)',
      description: `Extract every \`<Table>\` subtree from a Tagged PDF as a structured row/cell list,
optionally rendered as Markdown tables.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range. Format: "1-5", "3", or "1,3,5-7". Omit for all pages.
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

How it works: walks the document's StructTreeRoot depth-first (the same walker
as \`extract_structured_text\` / \`inspect_tags\`) and pulls cell text for each
\`<TR>\` → \`<TH>/<TD>\`, then collapses kerning whitespace (e.g. "消 費 税 法" →
"消費税法"). This sidesteps reading-order extraction's failure mode on
multi-column tables (typical of 新旧対照表 PDFs).

A Table that continues across a page break is ONE table (ISO 32000-2 §14.8.2.5
NOTE 2) — \`pages\` is an array, and a table touching the requested page range is
returned whole. Cell text honours \`/ActualText\` replacements (§14.9.4).

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

Returns:
  Markdown — \`# Extracted Tables\` summary block followed by one
  \`## Table N — Page(s) …\` section per table with a GFM table.

  JSON — \`{ isTagged, tables: [{ pages, index, headerRows, bodyRows, footerRows }],
  totalTables, pagesScanned, note? }\`. \`index\` is the table's 1-based position
  in logical content order, document-wide.

Limitations:
  - Untagged PDFs return an empty result and a \`note\`.
  - An encrypted PDF whose key cannot be derived from the empty user password returns
    \`isTagged\`, \`tables\` and \`totalTables\` as \`null\` with a \`note\`: the structure
    tree could not be read, which is not the same answer as "not tagged".
  - A file that is cut short (no readable cross-reference table) and lacks an object the
    structure tree refers to returns \`tables\` and \`totalTables\` as \`null\` with a \`note\`:
    this is not a document without tables.
  - A JSON response cut at the length limit lists every page that has a table not returned in
    \`truncation.omittedPages\`, including a page that is partly returned
    (\`truncation.partlyReturnedPages\`); passing it as \`pages\` reaches all remaining tables.
  - colspan/rowspan are not honoured (cells are listed in source order).
  - Nested tables are not emitted separately (their text appears in the outer cell).

Examples:
  - Pull 新旧対照表 from a kaisei tsutatsu PDF for diffing
  - Convert 帳票 (form template) tables into structured data`,
      inputSchema: ExtractTablesSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: ExtractTablesInput) => {
      // 構造木を読むために、pages の有無にかかわらずファイル全体を読む
      // （SPEC-READER-COMMON-ERRORS-009・011）
      const refused = await refuseIfWholeReadTooLarge(params.filePath);
      if (refused) return refused;
      try {
        const notes = await fileNotesOf(params.filePath);
        const result = withFileNotes(await extractTables(params.filePath, params.pages), notes);
        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(result, { hint: pagesHint('extract_tables'), pageKeyed: true })
            : truncateMarkdown(
                markdownWithFileNotes(formatTablesMarkdown(result), notes),
                pagesMarkdownHint('extract_tables'),
              ).text;
        return { content: [{ type: 'text' as const, text }] };
      } catch (error) {
        const err = handleStructuredError(error);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(err, null, 2) }],
          isError: true,
        };
      }
    },
  );
}
