/**
 * inspect_annotations - PDF annotation analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectAnnotationsInput, InspectAnnotationsSchema } from '../../schemas/tier2.js';
import { analyzeAnnotations } from '../../services/pdfjs-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatAnnotationsMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  pagesHint,
  pagesMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectAnnotations(server: McpServer): void {
  server.registerTool(
    'inspect_annotations',
    {
      title: 'Inspect PDF Annotations',
      description: `Extract and categorize all annotations in a PDF document, including annotations whose annotation flags (the annotation dictionary's F, ISO 32000-2 Table 167) hide them from the screen.

Args:
  - file_path (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range. Format: "1-5", "3", or "1,3,5-7". Omit for all pages.
  - response_format ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Total annotation count, breakdown by subtype (Link, Widget, Highlight, Text, etc.) and by page, flags for links/forms/markup presence, and individual annotation details. Each annotation carries annotationFlags (the F value, 0 when absent) and annotationFlagNames (e.g. ["Print", "NoView"]: not shown on screen but printed).

Examples:
  - Check for form fields (Widget annotations)
  - Find all links in a document
  - Inventory markup annotations (highlights, comments)`,
      inputSchema: InspectAnnotationsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectAnnotationsInput) => {
      try {
        const analysis = await analyzeAnnotations(params.file_path, params.pages);

        const text =
          params.response_format === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, {
                hint: pagesHint('inspect_annotations'),
                pageKeyed: true,
              })
            : truncateMarkdown(
                formatAnnotationsMarkdown(analysis),
                pagesMarkdownHint('inspect_annotations'),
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
