/**
 * compare_structure - Compare structures of two PDF documents.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type CompareStructureInput, CompareStructureSchema } from '../../schemas/tier3.js';
import { compareStructure } from '../../services/validation-service.js';
import { handleStructuredError, validatePdfPath } from '../../utils/error-handler.js';
import { formatCompareStructureMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerCompareStructure(server: McpServer): void {
  server.registerTool(
    'compare_structure',
    {
      title: 'Compare PDF Structures',
      description: `Compare the internal structures of two PDF documents and identify differences.

Args:
  - filePath1 (string): Path to the first PDF file (absolute, or relative to the input / output folders)
  - filePath2 (string): Path to the second PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Structural comparison including: property-by-property diff (page count, PDF version, encryption, tagged status, object counts, page dimensions, file size, catalog entries, signatures), font comparison (fonts unique to each file and shared fonts), and a summary.

  When non-white-space bytes follow the last %%EOF marker of a file, scope.file1.afterEof / scope.file2.afterEof ({ bytes, objects, reason }, the same values the single-file tools return) is set for that file only, and the Markdown has one line per such file. objects >= 1 means an incremental update was probably cut short: the compared values for that file (for example "Has Signatures") are those of the revision before it, and are not changed by this. Neither key is present when nothing follows the marker.

  When the cross-reference table of a file could not be read and was rebuilt from the objects found in the file, scope.file1.crossReference / scope.file2.crossReference ({ status: "rebuilt", reason }) is set for that file only, with one line per such file in Markdown: the compared values for that file cover only the objects that are in the file.

  The comparison needs both files, so an unreadable file is an error — but the error names which of the two could not be read, and says that the other one was fine.

Examples:
  - Compare two versions of the same document
  - Verify structural consistency across PDF exports
  - Identify differences in PDF generation pipelines`,
      inputSchema: CompareStructureSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: CompareStructureInput) => {
      try {
        // 引数の名前を本文に出すため、ここで先に確かめる（0.35.0。許可フォルダーの検査を含む）
        validatePdfPath(params.filePath1, 'filePath1');
        validatePdfPath(params.filePath2, 'filePath2');
        const result = await compareStructure(params.filePath1, params.filePath2);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(result, { hint: noNarrowingHint('compare_structure') })
            : truncateMarkdown(
                formatCompareStructureMarkdown(result),
                noNarrowingMarkdownHint('compare_structure'),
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
