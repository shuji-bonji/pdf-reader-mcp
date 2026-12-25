/**
 * inspect_signatures - PDF digital signature analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectSignaturesInput, InspectSignaturesSchema } from '../../schemas/tier2.js';
import {
  afterEofOfFile,
  markdownWithAfterEof,
  SIGNATURES_AFTER_EOF_NOTE,
  withAfterEof,
} from '../../services/recover-service.js';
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
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns:
  Total signature field count, signed/unsigned breakdown, and details for each field (signer name, reason, location, signing time, filter/subFilter).

Note: This tool inspects signature field structure only. Cryptographic signature verification is not performed.

  When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason }. objects of 1 or more (N G obj found there) means an incremental update was probably cut short: the counts are those of the revision before it, signature fields in the objects after the marker are not counted, and note says so — a count of 0 is then not "no signature".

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
        const counted = await analyzeSignatures(params.filePath);
        // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
        const afterEof = await afterEofOfFile(params.filePath);
        // SPEC-READER-INSPECT-SIGNATURES-006: 数は読んだ版のまま、読んでいない分があることを書く
        const analysis = withAfterEof(
          afterEof && afterEof.objects > 0
            ? { ...counted, note: `${counted.note} ${SIGNATURES_AFTER_EOF_NOTE}`.trim() }
            : counted,
          afterEof,
        );

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_signatures') })
            : truncateMarkdown(
                markdownWithAfterEof(formatSignaturesMarkdown(analysis), afterEof),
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
