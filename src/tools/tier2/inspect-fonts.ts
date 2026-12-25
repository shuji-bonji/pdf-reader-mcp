/**
 * inspect_fonts - PDF font analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectFontsInput, InspectFontsSchema } from '../../schemas/tier2.js';
import { analyzeFonts } from '../../services/font-service.js';
import {
  afterEofOfFile,
  markdownWithAfterEof,
  markdownWithCrossReference,
  withAfterEof,
  withCrossReference,
} from '../../services/recover-service.js';
import type { FontsAnalysis } from '../../types.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatFontsMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectFonts(server: McpServer): void {
  server.registerTool(
    'inspect_fonts',
    {
      title: 'Inspect PDF Fonts',
      description: `List all fonts used in a PDF document with their properties.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Font name, type (TrueType, Type1, CIDFont, etc.), encoding, embedded/subset status, and pages where each font is used.
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. If an object the font resources refer to is not in such a file, fonts and the three counts are null and scope.fonts is { status: "failed", code: "INVALID_PDF", reason, missingObjects }: this is not a document without fonts. When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason } and the Markdown says so in one line: objects of 1 or more (N G obj found there) means an incremental update was probably cut short and this result is the revision before it. The item is absent when only white space follows.

Examples:
  - Check if all fonts are embedded (required for PDF/A, PDF/X)
  - Identify font types and encodings
  - Find which pages use specific fonts`,
      inputSchema: InspectFontsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectFontsInput) => {
      try {
        const result = await analyzeFonts(params.filePath);
        const fonts = Array.from(result.fontMap.values());

        // 🔴 ページの木を辿れなかったときは 0 と言わない（SPEC-READER-INSPECT-FONTS-001・#79）
        const crossReference = result.crossReference;
        const missingObjects = result.missingObjects ?? [];
        const counted: FontsAnalysis =
          crossReference && missingObjects.length > 0
            ? // 🔴 参照先がファイルに無いフォントを飛ばして数えない（SPEC-READER-INSPECT-FONTS-002）
              {
                fonts: null,
                totalFontCount: null,
                embeddedCount: null,
                subsetCount: null,
                pagesScanned: result.pagesScanned,
                note:
                  'The fonts could not be counted: objects that the font resources refer to are ' +
                  `not in the file (${missingObjects.join(', ')}), whose cross-reference table ` +
                  'was rebuilt (the file may be cut short). This is not a document without fonts.',
                scope: {
                  crossReference,
                  fonts: {
                    status: 'failed',
                    code: 'INVALID_PDF',
                    reason:
                      'The cross-reference table was rebuilt, and objects referred to from the ' +
                      `font resources are not in the file: ${missingObjects.join(', ')}.`,
                    missingObjects,
                  },
                },
              }
            : withCrossReference<FontsAnalysis>(
                result.walked
                  ? {
                      fonts,
                      totalFontCount: fonts.length,
                      embeddedCount: fonts.filter((f) => f.isEmbedded).length,
                      subsetCount: fonts.filter((f) => f.isSubset).length,
                      pagesScanned: result.pagesScanned,
                      ...(result.note ? { note: result.note } : {}),
                    }
                  : {
                      fonts: null,
                      totalFontCount: null,
                      embeddedCount: null,
                      subsetCount: null,
                      pagesScanned: null,
                      ...(result.note ? { note: result.note } : {}),
                    },
                crossReference,
              );
        // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
        const afterEof = await afterEofOfFile(params.filePath);
        const analysis = withAfterEof(counted, afterEof);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_fonts') })
            : truncateMarkdown(
                markdownWithAfterEof(
                  markdownWithCrossReference(formatFontsMarkdown(analysis), crossReference),
                  afterEof,
                ),
                noNarrowingMarkdownHint('inspect_fonts'),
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
