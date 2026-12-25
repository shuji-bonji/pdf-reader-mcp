/**
 * inspect_catalog - document-level inventory from the catalog dictionary (#27).
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type InspectCatalogInput, InspectCatalogSchema } from '../../schemas/tier2.js';
import { applyXmpPolicy, inspectCatalog } from '../../services/catalog-service.js';
import {
  afterEofOfFile,
  markdownWithAfterEof,
  markdownWithCrossReference,
  withAfterEof,
} from '../../services/recover-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatCatalogMarkdown } from '../../utils/formatter.js';
import {
  CATALOG_MARKDOWN_HINT,
  catalogHint,
  formatJsonWithinLimit,
  type Json,
  type ResponseTruncation,
  truncateMarkdown,
} from '../../utils/response-limit.js';

export function registerInspectCatalog(server: McpServer): void {
  server.registerTool(
    'inspect_catalog',
    {
      title: 'Inspect PDF Catalog',
      description: `List a PDF's attachments (embedded files: name, MIME type, size, /AFRelationship), bookmarks (outline), layers, XMP declarations and open actions — the document-level components hanging off the catalog dictionary (ISO 32000-2 §7.7.2, Table 29) that page-oriented readers drop.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - maxOutlineItems (integer, 1-500, default 50): how many bookmark items to list (count and depth cover the whole tree)
  - outlineStart (integer, 1-10000, default 1): the bookmark item to start at, counted from 1 in document order. A response cut at the length limit names the value that continues the list
  - includeXmp (boolean, default false): also return the XMP packet text (capped at 64 KiB)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Returns, per entry:
  - outlines (/Outlines, §12.3.3): item count, depth, start (the position of the first item returned), and the items from there with title and target page. truncated is true whenever items were left out, by maxOutlineItems or by the length limit, and nextOutlineStart is then the outlineStart that continues the list. A named destination (§12.3.2.4) is looked up in the catalog /Dests and in the /Names → /Dests name tree and resolved to its page; named keeps the name, and namedResolution says where it was found or why page is null (not_found = the name is not defined, not_a_page = it does not point at a page of this document, unreadable = the lookup could not be done)
  - optionalContent (/OCProperties, §8.11.4): every layer's /Name, and the default configuration's BaseState / ON / OFF counts
  - embeddedFiles (/Names → /EmbeddedFiles, §7.7.4 / §7.11.4): file name, MIME type, size, /AFRelationship, description
  - associatedFiles (/AF, §14.13): count at document level
  - names: counts of the /Dests and /JavaScript name trees (document-level ECMAScript runs on open, §12.6.4.17)
  - metadata (/Metadata, §14.3.2): packet size, namespaces present, and the DECLARED values of pdfaid:*, pdfuaid:part and the W3C TDMRep tdm:reservation / tdm:policy
  - openAction (/OpenAction) and additionalActions (/AA, Table 200): action type (/S), target page or file or URI, whether /JS is present, length of the /Next chain
  - collection (/Collection, §12.3.5): whether the document is a portfolio

Each entry distinguishes { status: "absent" } (the catalog has no such key — an observed fact) from { status: "unreadable", reason } (the key is there but its value could not be reached). An encrypted document whose key cannot be derived reports every entry as unreadable, never as absent.

This tool reports what is written. A pdfuaid:part declaration is a claim about the structure tree, not a verdict on it (that is pdf-verify-mcp validate_conformance); tdm:reservation is the rights holder's statement, and whether to honour it is the caller's decision; an action with /JS is reported, not judged.
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. An entry whose target object is not in such a file is { status: "unreadable", reason, missingObjects }, and names.dests / names.javaScript are null rather than 0. When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason } and the Markdown says so in one line: objects of 1 or more (N G obj found there) means an incremental update was probably cut short and this result is the revision before it. The item is absent when only white space follows.

Examples:
  - Use the bookmarks as a table of contents: take an item's page, then pass it as pages to read_text, extract_structured_text or render_page to read only that chapter
  - List the embedded files (attachments) and their /AFRelationship, e.g. to read back what was attached
  - Find out whether a document carries attachments, layers or bookmarks before deciding how to read it
  - Read the XMP declarations (PDF/A, PDF/UA, TDMRep) that get_metadata, which reads the Info dictionary, does not see
  - See what a document will execute when opened (/OpenAction, /AA, document-level JavaScript)`,
      inputSchema: InspectCatalogSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: InspectCatalogInput) => {
      try {
        const inventory = await inspectCatalog(params.filePath, {
          maxOutlineItems: params.maxOutlineItems,
          outlineStart: params.outlineStart,
        });
        // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
        const afterEof = await afterEofOfFile(params.filePath);
        const output = withAfterEof(applyXmpPolicy(inventory, params.includeXmp), afterEof);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? formatJsonWithinLimit(output, {
                hint: catalogHint(params.outlineStart),
                adjust: outlinesCutToo,
              })
            : truncateMarkdown(
                markdownWithAfterEof(
                  markdownWithCrossReference(
                    formatCatalogMarkdown(output),
                    output.scope?.crossReference,
                  ),
                  afterEof,
                ),
                CATALOG_MARKDOWN_HINT,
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

/**
 * SPEC-READER-INSPECT-CATALOG-004（#85）: 応答の上限でしおりの項目を切ったときも、
 * `outlines.truncated` を true にし、続きを読むために渡す `nextOutlineStart` を書く。
 * これまでは `maxOutlineItems` で切ったかだけを見ていて、トップの `truncation.truncated` が
 * true なのに `outlines.truncated` が false の応答を返していた。
 */
function outlinesCutToo(value: Json, truncation: Omit<ResponseTruncation, 'hint'>): Json {
  if (truncation.path !== 'outlines.items' || truncation.returned === undefined) return value;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  const outlines = value.outlines;
  if (outlines === null || typeof outlines !== 'object' || Array.isArray(outlines)) return value;
  const start = typeof outlines.start === 'number' ? outlines.start : 1;
  return {
    ...value,
    outlines: { ...outlines, truncated: true, nextOutlineStart: start + truncation.returned },
  };
}
