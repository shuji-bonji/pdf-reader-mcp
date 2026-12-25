/**
 * inspect_structure - PDF internal structure analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectStructureInput, InspectStructureSchema } from '../../schemas/tier2.js';
import { markdownWithCrossReference } from '../../services/recover-service.js';
import { analyzeStructure } from '../../services/structure-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatStructureMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectStructure(server: McpServer): void {
  server.registerTool(
    'inspect_structure',
    {
      title: 'Inspect PDF Structure',
      description: `Examine PDF internal object structure including catalog entries, page tree, and object statistics.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Catalog entries (keys and COS types), page tree info (page count, MediaBox samples), object statistics, and encryption status.

Object statistics report three separate counts:
  - byType: the COS type of each indirect object (ISO 32000-2 §7.3) — one of
    dict, stream, array, name, string, integer, real, boolean, null, ref
  - byDocType: the /Type of each dictionary (Catalog, Pages, Page, Font, ObjStm, XRef, ...)
  - unreadable: objects the cross-reference table names but that could not be read.
    This is counted apart from totalObjects: 0 means "every object was read", not "nothing was checked".
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written.

Examples:
  - Examine document catalog for structural features
  - Count PDF objects and streams
  - Check page dimensions across the document`,
      inputSchema: InspectStructureSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectStructureInput) => {
      try {
        const analysis = await analyzeStructure(params.filePath);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_structure') })
            : truncateMarkdown(
                markdownWithCrossReference(
                  formatStructureMarkdown(analysis),
                  analysis.scope?.crossReference,
                ),
                noNarrowingMarkdownHint('inspect_structure'),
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
