/**
 * inspect_form - フォームのフィールド（名前・種類・値）を読む（SPEC-READER-INSPECT-FORM-001・#83）。
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectFormInput, InspectFormSchema } from '../../schemas/tier2.js';
import { analyzeForm } from '../../services/form-service.js';
import {
  fileNotesOf,
  markdownWithFileNotes,
  withFileNotes,
} from '../../services/recover-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatFormMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  noNarrowingHint,
  noNarrowingMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectForm(server: McpServer): void {
  server.registerTool(
    'inspect_form',
    {
      title: 'Inspect PDF Form Fields',
      description: `Read the fields of a PDF interactive form (AcroForm): name, kind, and value.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

Returns:
  totalFields and one entry per terminal field (ISO 32000-2 §12.7.4): name (the fully qualified name, partial names joined with "."), kind (text / checkbox / radio / dropdown / optionlist / button / signature / unknown), value, defaultValue, options, flags (readOnly / required / noExport), alternateName (/TU), and widgets (page, objectNumber, appearanceState = /AS). Values use the shape a form-filling tool takes: text as a string, checkbox as true/false, radio as the /Opt export value (or the state name when there is no /Opt), choice fields as an array of strings. Signature and push-button fields carry no value. Also hasXfa and needAppearances.

When the fields could not be looked for (an encrypted document whose key cannot be derived, an unreadable catalog, or a file cut short so that /Fields or /Kids points to missing objects), totalFields and fields are null and scope.formFields says why: this is not a document without fields. This tool reports what the file holds; it does not judge whether values and appearances agree.`,
      inputSchema: InspectFormSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectFormInput) => {
      try {
        const notes = await fileNotesOf(params.filePath);
        const analysis = withFileNotes(await analyzeForm(params.filePath), notes);
        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, { hint: noNarrowingHint('inspect_form') })
            : truncateMarkdown(
                markdownWithFileNotes(formatFormMarkdown(analysis), notes),
                noNarrowingMarkdownHint('inspect_form'),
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
