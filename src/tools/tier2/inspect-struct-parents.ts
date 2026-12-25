/**
 * inspect_struct_parents - the structural parent tree and the objects that point into it.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectStructParentsInput, InspectStructParentsSchema } from '../../schemas/tier2.js';
import {
  fileNotesOf,
  markdownWithFileNotes,
  withFileNotes,
} from '../../services/recover-service.js';
import { inspectStructParents } from '../../services/struct-parents-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatStructParentsMarkdown } from '../../utils/formatter.js';

export function registerInspectStructParents(server: McpServer): void {
  server.registerTool(
    'inspect_struct_parents',
    {
      title: 'Inspect the Structural Parent Tree',
      description: `Count what links page content back to structure elements in a Tagged PDF: the structural parent tree (/ParentTree, ISO 32000-2 §14.7.5.4) and the pages, annotations and XObjects whose StructParents / StructParent key points into it. Use it after a tagged PDF has been edited (pages, annotations or form fields added or removed), to see whether those links are still there — the element counts of the structure tree do not change when they are lost.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

Returns:
  - parentTree: nodes, leaves, depth, entries, least and greatest key, /ParentTreeNextKey, and a record of places that depart from the number-tree rules.
  - holders: how many pages carry StructParents, how many annotations and XObjects carry StructParent / StructParents, and for each kind how many of those keys are not in the parent tree.
  - keysHeldByMoreThanOneObject, and up to 10 examples of objects whose key is not in the parent tree.
  - scope: what was walked (pages, annotations in /Annots, XObjects in page resources) and what was not (objects no page refers to, annotation appearance streams), and scope.structParents: { status: "read" } when everything to be walked was found.
  When the file is cut short (no readable cross-reference table) and a page, annotation, XObject or parent tree node to be walked is not in the file, the counts are null and scope.structParents is { status: "failed", code: "INVALID_PDF", reason, missingObjects }: this is not a document without those links.
  Counts only. It does not say whether the file is correct: that judgement is pdf-verify-mcp's.
  When the structure tree could not be read (encrypted with a key that cannot be derived, or an unreadable catalog) structTreeRoot and the counts are null and a note says why; an untagged PDF has structTreeRoot false.`,
      inputSchema: InspectStructParentsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectStructParentsInput) => {
      try {
        const notes = await fileNotesOf(params.filePath);
        const report = withFileNotes(await inspectStructParents(params.filePath), notes);
        const text =
          params.responseFormat === ResponseFormat.JSON
            ? JSON.stringify(report, null, 2)
            : markdownWithFileNotes(formatStructParentsMarkdown(report), notes);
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
