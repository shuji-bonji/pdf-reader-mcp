/**
 * inspect_tags - Tagged PDF structure tree analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectTagsInput, InspectTagsSchema } from '../../schemas/tier2.js';
import { analyzeTags } from '../../services/struct-tree-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatTagsMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectTags(server: McpServer): void {
  server.registerTool(
    'inspect_tags',
    {
      title: 'Inspect Tagged PDF Structure',
      description: `Analyze the Tagged PDF structure tree for accessibility assessment.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Whether the PDF is tagged, the structure tree hierarchy with roles, max nesting depth, total element count, and role distribution (e.g., Document, P, H1, Table, Figure).
  For an encrypted PDF whose key cannot be derived from the empty user password, isTagged and the counts are null and a note says why: the structure tree could not be read, which is not the same answer as "not tagged".
  scope.structureTree is { status: "read" }, or { status: "failed", code, reason } when the structure tree could not be read.
  When the file is cut short (no readable cross-reference table) and an object the structure tree refers to is not in the file, rootTag and the counts are null and scope.structureTree is { status: "failed", code: "INVALID_PDF", reason, missingObjects }: this is not a document without structure elements.

Examples:
  - Check if a PDF is tagged for accessibility (PDF/UA)
  - Inspect the tag hierarchy and role distribution
  - Assess document structure quality`,
      inputSchema: InspectTagsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectTagsInput) => {
      try {
        const analysis = await analyzeTags(params.filePath);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_tags') })
            : truncateMarkdown(
                formatTagsMarkdown(analysis),
                noNarrowingMarkdownHint('inspect_tags'),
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
