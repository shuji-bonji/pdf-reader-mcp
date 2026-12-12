/**
 * inspect_signatures - PDF digital signature analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectSignaturesInput, InspectSignaturesSchema } from '../../schemas/tier2.js';
import { analyzeSignatures } from '../../services/signature-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatSignaturesMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectSignatures(server: McpServer): void {
  server.registerTool(
    'inspect_signatures',
    {
      title: 'Inspect PDF Digital Signatures',
      description: `Examine digital signature fields in a PDF document.

Args:
  - file_path (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - response_format ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Total signature field count, signed/unsigned breakdown, and details for each field (signer name, reason, location, signing time, filter/subFilter).

Note: This tool inspects signature field structure only. Cryptographic signature verification is not performed.

Examples:
  - Check if a PDF has been digitally signed
  - Inspect signer information and signing dates
  - Verify signature field structure`,
      inputSchema: InspectSignaturesSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectSignaturesInput) => {
      try {
        const analysis = await analyzeSignatures(params.file_path);

        const text =
          params.response_format === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_signatures') })
            : truncateMarkdown(
                formatSignaturesMarkdown(analysis),
                noNarrowingMarkdownHint('inspect_signatures'),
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
