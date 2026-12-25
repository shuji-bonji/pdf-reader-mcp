/**
 * read_text - Text extraction with Y-coordinate-based reading order.
 */

import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type ReadTextInput, ReadTextSchema } from '../../schemas/tier1.js';
import { extractTextWithScope } from '../../services/pdfjs-service.js';
import { bothFailedError, bothHalves, formatReadingScope } from '../../services/reading-scope.js';
import { afterEofOfFile, crossReferenceOfFile } from '../../services/recover-service.js';
import {
  byPage,
  observeExtractability,
  summarizeExtractability,
} from '../../services/text-extractability-service.js';
import type { PageText } from '../../types.js';
import { formatPageTextsMarkdown } from '../../utils/formatter.js';
import {
  formatJsonWithinLimit,
  pagesHint,
  pagesMarkdownHint,
  truncateMarkdown,
} from '../../utils/response-limit.js';
import { refuseIfWholeReadTooLarge } from '../whole-read-guard.js';

export function registerReadText(server: McpServer): void {
  server.registerTool(
    'read_text',
    {
      title: 'Read PDF Text',
      description: `Extract text content from a PDF document with Y-coordinate-based reading order preservation.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range to extract. Format: "1-5", "3", or "1,3,5-7". **Omitting it means ALL pages** — on a large document that consumes the whole response budget in one call. Past ~50 pages, search_text first and pass an explicit range here.
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')
  - splitColumns (1 | 2 | 3, optional): Column-aware reordering for untagged multi-column PDFs. Default 1 = existing Y-sort.
  - compactWhitespace (boolean, optional): Collapse whitespace runs (incl. U+3000) to one ASCII space and trim each line. Default false.

Every page also reports how much of its text could be converted to Unicode (ISO 32000-2 §9.10.1): \`extracted\`, \`no_text_layer\` (no text-showing operator, image content present — reading it needs OCR or a rendered page), \`not_extractable\` (a font used here offers no route to Unicode, so text is missing or wrong), or \`not_observed\` (encrypted or unreadable content stream). An empty result is therefore never by itself evidence that a page has no text.

Two separate readings produce that answer: taking the characters off the page, and observing whether those characters have a route to Unicode. Either can fail on its own, so the response says which of the two was done, under \`scope\`. When the characters were taken but the observation could not run, the text is still returned and \`extractability\` is left off the pages — absent is not \`extracted\`. When the characters could not be taken but the observation ran, \`text\` is \`null\` (not \`""\`, which would say the page has no text) and the per-page observation still tells you whether the page has any text-showing operator at all. Only when neither reading could be done is this an error, and it then names both reasons.

Text is extracted page by page, sorted by vertical position (top to bottom) then horizontal position (left to right), providing natural reading order.

\`/ActualText\` replacements (ISO 32000-2 §14.9.4) are resolved, on both of the paths that clause defines: the \`/ActualText\` of a structure element, and the one in a \`Span\` marked-content property list — the latter occurs in untagged documents too. So a word carried as ActualText (ligature substitutes, hyphenation fixes) reads here the way a person viewing the page sees it, not in its glyph form.

For **tagged** PDFs, \`extract_structured_text\` is still the better tool when order matters: it returns text in logical content order (ISO 32000-2 §14.8.2.5), which this tool does not — read_text sorts by coordinate. Tables in tagged PDFs are best read with \`extract_tables\`.

For **untagged** multi-column PDFs (e.g. older 新旧対照表 PDFs that lack a structure tree), pass \`splitColumns: 2\` or \`3\` to bucket items by X-coordinate left-to-right.

For Japanese form-style PDFs (帳票・様式) where U+3000 fullwidth spaces are used as visual indentation, pass \`compactWhitespace: true\` to collapse runs of whitespace to a single ASCII space. Cuts 20–40% of token consumption without losing content.

Returns:
  \`{ scope, pages }\`. \`scope.actualText.method\` says how structure-element /ActualText was looked up: \`parentTree\` (only the pages asked for), \`fullWalk\` (whole structure tree; \`reason\` says why when \`pages\` was given) or \`none\`. \`pages\` is the extracted text organized by page number, preceded by the extractability tally. With \`splitColumns >= 2\`, columns are separated by a blank line so a downstream LLM can tell them apart.
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason } and the Markdown says so in one line: objects of 1 or more (N G obj found there) means an incremental update was probably cut short and this result is the revision before it. The item is absent when only white space follows.

Examples:
  - Extract all text: { filePath: "/path/to/doc.pdf" }
  - Untagged 新旧対照表: { filePath: "/path/to/older-shinkyu.pdf", splitColumns: 2 }
  - Japanese form template: { filePath: "/path/to/form.pdf", compactWhitespace: true }`,
      inputSchema: ReadTextSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: ReadTextInput) => {
      // pages が無ければ全ページを回り、ファイル全体を読む（SPEC-READER-COMMON-ERRORS-009・011）
      if (params.pages === undefined) {
        const refused = await refuseIfWholeReadTooLarge(params.filePath);
        if (refused) return refused;
      }
      // 🔴 2 本を Promise.all に入れない。先に失敗したほうの理由だけが残り、
      // もう片方の答えが捨てられる（0.13.0 まではそうなっていた）。
      const {
        text: extraction,
        observation,
        scope,
      } = await bothHalves(
        () =>
          extractTextWithScope(params.filePath, params.pages, {
            splitColumns: params.splitColumns,
            compactWhitespace: params.compactWhitespace,
          }),
        // #21: an empty (or shortened) result is not evidence that the page
        // has no text. The state says which of the three §9.10.1 conditions
        // produced what is above it.
        () => observeExtractability(params.filePath, params.pages),
      );

      if (!extraction.ok && !observation.ok) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(bothFailedError(extraction.error, observation.error), null, 2),
            },
          ],
          isError: true,
        };
      }

      const observations = observation.ok ? observation.value : [];
      const observed = byPage(observations);
      // SPEC-READER-ACTUAL-TEXT-004: /ActualText の表をどう作ったか
      if (extraction.ok) scope.actualText = extraction.value.actualText;
      // SPEC-READER-COMMON-ERRORS-018: 相互参照表を作り直して読んだことを書く
      const crossReference = await crossReferenceOfFile(params.filePath);
      if (crossReference) scope.crossReference = crossReference;
      // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
      const afterEof = await afterEofOfFile(params.filePath);
      if (afterEof) scope.afterEof = afterEof;
      const pages: PageText[] = extraction.ok
        ? extraction.value.pages.map((page) => ({
            ...page,
            ...(observed.has(page.page) ? { extractability: observed.get(page.page) } : {}),
          }))
        : // 文字は取り出せなかった。ページの一覧は観測側から取る。
          // text は null —— '' と書くと「このページに文字は無い」と言ったことになる。
          observations.map((o) => ({ page: o.page, text: null, extractability: o }));

      let text: string;
      if (params.responseFormat === ResponseFormat.JSON) {
        text = formatJsonWithinLimit(
          { scope, pages },
          { hint: pagesHint('read_text'), pageKeyed: true },
        );
      } else {
        const banner = observation.ok ? summarizeExtractability(observations) : [];
        text = [
          ...formatReadingScope(scope),
          '',
          ...banner,
          '',
          formatPageTextsMarkdown(pages),
        ].join('\n');
        text = truncateMarkdown(text, pagesMarkdownHint('read_text')).text;
      }
      const finalText = text;

      return {
        content: [{ type: 'text' as const, text: finalText }],
      };
    },
  );
}
