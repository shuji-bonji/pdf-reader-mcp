/**
 * inspect_fonts - PDF font analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectFontsInput, InspectFontsSchema } from '../../schemas/tier2.js';
import { analyzeFonts } from '../../services/font-service.js';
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
        const analysis: FontsAnalysis = result.walked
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
            };

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_fonts') })
            : truncateMarkdown(
                formatFontsMarkdown(analysis),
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
