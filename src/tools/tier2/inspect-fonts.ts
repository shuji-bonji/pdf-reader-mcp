/**
 * inspect_fonts - PDF font analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectFontsInput, InspectFontsSchema } from '../../schemas/tier2.js';
import { analyzeFonts } from '../../services/font-service.js';
import { markdownWithCrossReference, withCrossReference } from '../../services/recover-service.js';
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
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. If an object the font resources refer to is not in such a file, fonts and the three counts are null and scope.fonts is { status: "failed", code: "INVALID_PDF", reason, missingObjects }: this is not a document without fonts.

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
        const analysis: FontsAnalysis =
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

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_fonts') })
            : truncateMarkdown(
                markdownWithCrossReference(formatFontsMarkdown(analysis), crossReference),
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
