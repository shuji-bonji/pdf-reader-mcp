/**
 * inspect_annotations - PDF annotation analysis.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectAnnotationsInput, InspectAnnotationsSchema } from '../../schemas/tier2.js';
import { analyzeAnnotations } from '../../services/pdfjs-service.js';
import {
  fileNotesOf,
  markdownWithFileNotes,
  withFileNotes,
} from '../../services/recover-service.js';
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
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range. Format: "1-5", "3", or "1,3,5-7". Omit for all pages.
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

Returns:
  Total annotation count, breakdown by subtype (Link, Widget, Highlight, Text, etc.) and by page, flags for links/forms/markup presence, and individual annotation details. Each annotation carries annotationFlags (the F value, 0 when absent) and annotationFlagNames (e.g. ["Print", "NoView"]: not shown on screen but printed). rect is the file's Rect as [x1, y1, x2, y2] (lower-left, upper-right), null when absent or not 4 numbers, not the box a viewer draws.
  appearance is the file's AP: normal / rollover / down are "stream", "subdict", "absent" (a missing R or D means N is used) or "unreadable"; states lists N's subdictionary keys; sameAsNormal says whether R / D are the same object as N. appearance is null when there is no AP (allowed for Link, Popup, Projection). appearanceState is the AS name. Nothing is judged. hasAppearance is pdf.js's view (true for a widget when NeedAppearances is set); NeedAppearances itself is in inspect_form.
  scope says what was read: scope.annotations ({ status: "read" }) and scope.pagesRead (the pages read, in the form pages takes). A response cut at the length limit also has scope.notReturnedPages, equal to truncation.omittedPages.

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
        const notes = await fileNotesOf(params.filePath);
        const analysis = withFileNotes(
          await analyzeAnnotations(params.filePath, params.pages),
          notes,
        );

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(analysis, {
                hint: pagesHint('inspect_annotations'),
                pageKeyed: true,
              })
            : truncateMarkdown(
                markdownWithFileNotes(formatAnnotationsMarkdown(analysis), notes),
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
