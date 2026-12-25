/**
 * locate_objects - object number → page and rectangle (Issue #20).
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type LocateObjectsInput, LocateObjectsSchema } from '../../schemas/tier2.js';
import { locateObjects } from '../../services/object-locator.js';
import {
  afterEofOfFile,
  markdownWithAfterEof,
  markdownWithCrossReference,
  withAfterEof,
} from '../../services/recover-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatObjectLocationsMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  LOCATE_OBJECTS_MARKDOWN_HINT,
  locateObjectsHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerLocateObjects(server: McpServer): void {
  server.registerTool(
    'locate_objects',
    {
      title: 'Locate PDF Objects (object number → page and rectangle)',
      description: `Report where the given objects sit on the page.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - objectNumbers (number[]): Object numbers to locate, e.g. [25, 27]
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Bridges "which object" to "which coordinates": pdf-verify-mcp's verify_integrity names the objects an incremental update changed, and pdf-writer-mcp's add_annotation wants a page number and a rectangle. The rectangle is returned in PDF user space (origin bottom-left, pt, x1 < x2 and y1 < y2 — ISO 32000-1 §7.9.5 normalised form), which is exactly what add_annotation takes.

Returns:
  Per object: whether it exists, its /Type and /Subtype, and the places it occupies, each with the basis the coordinates rest on:
  - annotation-rect — the object's own /Rect. Exact.
  - page-box — the object is a page; the rectangle is its crop/media box.
  - page-content-stream — the object draws the page; the rectangle is the WHOLE page, not the part that changed.
  - page-resource — a font, image or colour space used by the page. No rectangle exists for it.

Limits (observations, not judgements):
  - Narrowing a content stream to the paragraph that moved needs a content-stream walk with graphics state; this tool does not do it and says so rather than inventing a rectangle.
  - An object that does not exist (freed by a later revision) is returned with found: false — not as "no coordinates".
  - In an encrypted document, coordinates and types are still reliable (numbers and names are not encrypted, ISO 32000-1 §7.6.2) but field names are reported as null instead of mojibake.
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. An object number not found in such a file is reported with found: false and a reason that says the file may be cut short, not that the object was freed. When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason } and the Markdown says so in one line: objects of 1 or more (N G obj found there) means an incremental update was probably cut short and this result is the revision before it. The item is absent when only white space follows.

Examples:
  - Turn verify_integrity's "obj 27 was added after signing" into a page and rectangle
  - Find which page a changed form field widget is on before annotating it`,
      inputSchema: LocateObjectsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: LocateObjectsInput) => {
      try {
        // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
        const afterEof = await afterEofOfFile(params.filePath);
        const result = withAfterEof(
          await locateObjects(params.filePath, params.objectNumbers),
          afterEof,
        );

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(result, { hint: locateObjectsHint })
            : truncateMarkdown(
                markdownWithAfterEof(
                  markdownWithCrossReference(
                    formatObjectLocationsMarkdown(result),
                    result.scope?.crossReference,
                  ),
                  afterEof,
                ),
                LOCATE_OBJECTS_MARKDOWN_HINT,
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
