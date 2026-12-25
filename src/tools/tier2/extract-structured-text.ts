/**
 * extract_structured_text - structure-preserving text extraction (M-8).
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import {
  type ExtractStructuredTextInput,
  ExtractStructuredTextSchema,
} from '../../schemas/tier2.js';
import { bothFailedError, bothHalves, formatReadingScope } from '../../services/reading-scope.js';
import { fileNotesOf } from '../../services/recover-service.js';
import { extractStructuredText } from '../../services/struct-tree-service.js';
import {
  observeExtractability,
  summarizeExtractability,
} from '../../services/text-extractability-service.js';
import type { StructuredTextResult } from '../../types.js';
import { formatStructuredTextMarkdown } from '../../utils/formatter.js';
import {
  fitsWithinLimit,
  formatJsonWithinLimit,
  leafPagesOfFirst,
  pagesHint,
  pagesMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';
import { refuseIfWholeReadTooLarge } from '../whole-read-guard.js';

export function registerExtractStructuredText(server: McpServer): void {
  server.registerTool(
    'extract_structured_text',
    {
      title: 'Extract Structured Text',
      description: `Extract a tagged PDF's text in logical content order, with each piece labelled by its structure type.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range ("1-5", "3", "1,3,5-7"). Omit for all pages.
    An element that touches the range is returned whole, even if it continues outside it.
  - roles (string[], optional): Structure types to include, e.g. ["H1","H2"] for an outline
  - includeBbox (boolean): Also report where each element is drawn (default: false)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

This answers "what is the text of the H1?" — which read_text (flat, coordinate order),
inspect_tags (structure, no text) and extract_tables (text, tables only) each cannot.

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

Returns:
  isTagged, the document language, and a flat list of elements in logical content order.
  Each element has: role, depth (nesting; top level is 0), text, pages, and optionally
  alt / label / rows / boxes / boxNote.

  \`scope\` says which of the two readings behind that answer were done — reading the structure tree, and observing whether the characters under it have a route to Unicode (ISO 32000-2 §9.10.1). When the structure tree could not be read, \`isTagged\` and \`elements\` are \`null\` rather than \`false\` and \`[]\`: "not read" and "read and found no tags" are different answers. The same holds for a file that is cut short (no readable cross-reference table) and lacks an object the structure tree refers to. A JSON response cut at the length limit lists every page that has an element not returned in \`truncation.omittedPages\`, including a page that is partly returned (\`truncation.partlyReturnedPages\`), and returns \`extractability\` only for the pages of the returned elements.

  The list is flat with a depth field rather than nested — a depth-first pre-order plus
  depth encodes the tree exactly, so nothing is lost. Table is the exception and carries
  rows, because a table is two-dimensional and depth cannot express "row 2, column 3".

Key properties:
  - Order is a depth-first traversal of the document's structure tree, which is how
    ISO 32000-2 §14.8.2.5 defines logical content order.
  - An element that spans pages stays ONE element (pages is an array). A paragraph
    split across a page break is returned as one paragraph, not two.
  - ActualText replaces the glyphs when present (§14.9.4: "a replacement, not a
    description"). Alt is reported separately in alt and never as text — it describes
    content that has no text (§14.9.3), so it must not leak into the body.
  - Lbl (a list bullet or number) is reported in label, not mixed into text.
  - A list nested in an item is returned as its own L and LI elements right after the
    parent item, never folded into the item's text. Inside the item's LBody (ISO 32000-1
    Table 336) it sits one level below the LI, since LBody itself is not returned; as a
    direct child of the parent L (ISO 32000-2 §14.8.4.8.2) it sits at the LI's level.
    Either way the item's pages and boxes cover its own label and body only, like its text;
    the nested L's own pages and boxes cover the nested items.
  - Artifacts (page numbers, running heads) are excluded: §14.8.2.5 NOTE 3 puts them
    outside the logical content order.

With includeBbox (answers "where is this paragraph?", so an annotation can be placed on it):
  Each element gains boxes — ONE RECTANGLE PER PAGE, because an element that spans pages
  has no single rectangle. Each is { page, rect: {x1,y1,x2,y2}, basis } in PDF default user
  space (origin bottom-left, pt, already normalised), which is exactly what pdf-writer-mcp
  add_annotation takes: no coordinate system has to be reinterpreted in between. /Rotate and
  a shifted /CropBox do not affect it.

  basis says how strong the claim is, and the two are not the same kind of claim:
    - layout-attribute-bbox — the /BBox the file DECLARES for the element (ISO 32000-2
      Table 379). A statement by the producer about its own geometry, reported as-is.
      This is the only source for content that has no text.
    - text-extent — MEASURED from the text the element owns: baseline origin plus the
      font's ascent/descent. That is the line box, not the glyph outlines. Images and
      vector drawings contribute nothing to it.

  When a declared /BBox does not cover the text measured inside it, that disagreement is
  reported in boxNote rather than smoothed over.

  An element with no rectangle has no boxes and carries boxNote saying why — a Figure
  holding one image is the usual case (§14.8.4.8.5: such an element "should have a BBox
  attribute"). Absent is not zero-sized, and neither is guessed at.

  With pages as well, boxes cover the pages of the range only, measured from the content on
  those pages. An element that reaches past the range (a Document or Sect spanning the whole
  document, a paragraph continuing on the next page) lists the pages it was not measured on in
  boxesOmittedPages, in the form pages takes; pass them as pages to get those rectangles.

Untagged PDFs return isTagged: false with a reason and no elements. Nothing is guessed
from coordinates — §14.8.2.5 NOTE 1 is explicit that page order need not match logical
order, so a guess could not be trusted. To add a structure scaffold, use pdf-writer-mcp
ensure_tagged and retry.

Examples:
  - Extract a document outline: { filePath: "/doc.pdf", roles: ["H1","H2","H3"] }
  - Get content for reflow / conversion, structure preserved: { filePath: "/doc.pdf" }
  - Read the text of a specific section's pages: { filePath: "/doc.pdf", pages: "4-6" }
  - Find where to put an annotation:
    { filePath: "/doc.pdf", roles: ["P"], includeBbox: true } → hand a box straight to
    pdf-writer-mcp add_annotation. To go the other way, from an object number a diff
    reported to a rectangle, use locate_objects.`,
      inputSchema: ExtractStructuredTextSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: ExtractStructuredTextInput) => {
      // pages が無ければ全ページの文字を読み、ファイル全体を読む。pages があれば、返す要素の
      // 文字が載っているページだけを範囲ごとに読む（SPEC-READER-COMMON-ERRORS-009・011、#67）
      if (params.pages === undefined) {
        const refused = await refuseIfWholeReadTooLarge(params.filePath);
        if (refused) return refused;
      }
      // 🔴 構造木の読み取りと §9.10.1 の観測は別々に失敗しうる。
      const {
        text: structured,
        observation,
        scope,
      } = await bothHalves(
        () =>
          extractStructuredText(params.filePath, {
            pages: params.pages,
            roles: params.roles,
            includeBbox: params.includeBbox,
          }),
        // #21: logical order does not make characters convertible. A tagged
        // page drawn with an Identity-H font that has no /ToUnicode returns a
        // correct tree over unreadable text, and that has to be visible here
        // too — otherwise this is the one path that still hides it.
        () => observeExtractability(params.filePath, params.pages),
      );

      if (!structured.ok && !observation.ok) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(bothFailedError(structured.error, observation.error), null, 2),
            },
          ],
          isError: true,
        };
      }

      // 切れたファイルを読んだこと（SPEC-READER-COMMON-ERRORS-022・023）。read_text と同じ欄に書く
      const notes = await fileNotesOf(params.filePath);
      if (notes.crossReference) scope.crossReference = notes.crossReference;
      if (notes.afterEof) scope.afterEof = notes.afterEof;

      const observations = observation.ok ? observation.value : [];
      // 構造木が読めなかったときは null を置く。false は「タグが無いと観測した」であり、
      // 読めなかったこととは違う。
      const result: StructuredTextResult = structured.ok
        ? { scope, ...structured.value, extractability: observations }
        : { scope, isTagged: null, lang: null, elements: null, extractability: observations };

      const text =
        params.responseFormat === ResponseFormat.JSON
          ? formatStructuredJson(result)
          : truncateMarkdown(
              [
                ...formatReadingScope(scope),
                '',
                ...(observation.ok ? summarizeExtractability(observations) : []),
                '',
                formatStructuredTextMarkdown(result),
              ].join('\n'),
              pagesMarkdownHint('extract_structured_text'),
            ).text;
      return { content: [{ type: 'text' as const, text }] };
    },
  );
}

const ROLES_NARROWING = 'pass roles (for example ["P", "H1"]) to return fewer elements';

/**
 * JSON の応答を上限に収める。切れる一覧は 2 つある —— 構造要素の `elements` と、ページごとの
 * 観測の `extractability`。0.48.x まではいちばん大きな一覧から切っていて、138 ページの文書では
 * `extractability` が上限の大半を使い、要素は根の 1 個しか返らなかった。
 *
 * - `extractability` を外しても収まらないとき: `elements` を切り、`extractability` は返す要素の
 *   うち子孫を持たない要素が載っているページの分だけにする（SPEC-READER-RESPONSE-LIMIT-007）
 * - 外せば収まるとき: 要素は全部返し、`extractability` だけを切る。ページの文字は返しているので
 *   `scope.notReturnedPages` を書かない（SPEC-READER-RESPONSE-LIMIT-008）
 */
function formatStructuredJson(result: StructuredTextResult): string {
  const elements = result.elements;
  const observations = result.extractability ?? [];
  const base = pagesHint('extract_structured_text', ROLES_NARROWING);
  if (elements === null || fitsWithinLimit(result)) {
    return formatJsonWithinLimit(result, { hint: base, pageKeyed: true });
  }
  if (fitsWithinLimit({ ...result, extractability: [] })) {
    return formatJsonWithinLimit(result, {
      first: 'extractability',
      pageKeyed: true,
      scopePages: (t) => t.path !== 'extractability',
      hint: (t, context) =>
        t.path === 'extractability' && t.omittedPages
          ? `All ${elements.length} elements are returned. Only the per-page extractability list was cut: it does not have pages ${t.omittedPages}. Call extract_structured_text again with pages: "${t.omittedPages}" to get extractability for those pages.`
          : base(t, context),
    });
  }
  return formatJsonWithinLimit(result, {
    first: 'elements',
    pageKeyed: true,
    hint: base,
    amend: (value, t) => {
      if (t.path !== 'elements' || t.returned === undefined) return { value, truncation: t };
      const pages = leafPagesOfFirst(elements, t.returned);
      const kept = observations.filter((o) => pages.has(o.page));
      if (kept.length === observations.length) return { value, truncation: t };
      return {
        value: { ...(value as object), extractability: kept } as unknown as typeof value,
        truncation: {
          ...t,
          nestedCuts: [
            ...(t.nestedCuts ?? []).filter((c) => c.path !== 'extractability'),
            { path: 'extractability', returned: kept.length, total: observations.length },
          ],
        },
      };
    },
  });
}
