/**
 * search_text - Full-text search within a PDF.
 */

import type { McpServer } from '@modelcontextprotocol/server';
import { MAX_SEARCH_RESULTS, ResponseFormat } from '../../constants.js';
import { type SearchTextInput, SearchTextSchema } from '../../schemas/tier1.js';
import { searchText } from '../../services/pdfjs-service.js';
import { bothFailedError, bothHalves, formatReadingScope } from '../../services/reading-scope.js';
import { afterEofOfFile, crossReferenceOfFile } from '../../services/recover-service.js';
import { observeExtractability } from '../../services/text-extractability-service.js';
import type { SearchResult } from '../../types.js';
import { formatSearchResultMarkdown } from '../../utils/formatter.js';
import { refuseIfWholeReadTooLarge } from '../whole-read-guard.js';

export function registerSearchText(server: McpServer): void {
  server.registerTool(
    'search_text',
    {
      title: 'Search PDF Text',
      description: `Search for text within a PDF document. Returns matching locations with surrounding context.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - query (string): Text to search for (case-insensitive, 1-500 chars)
  - pages (string, optional): Page range to search. Omit for all pages.
  - contextChars (number): Characters of context before/after match (default: 80)
  - maxResults (number): Maximum matches to return (default: 20, max: 100)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Case-insensitive search across all or specified pages. Each match includes the page number, the matched text, and configurable surrounding context.

The search runs over the same text \`read_text\` returns, so \`/ActualText\` replacements (ISO 32000-2 §14.9.4) match: a word carried as ActualText (ligature substitutes, hyphenation fixes) is found under the spelling a viewer shows, not under its glyph form. Rarely, a page's marked content cannot be aligned with the extracted text and the replacement is left unresolved; when that happens on a search with no hits, the result carries a \`note\` naming those pages.

Returns:
  Search matches with page number, matched text, and surrounding context, plus \`scope\` — which of the two readings behind the answer were done: searching the characters on the page, and observing whether those characters have a route to Unicode (ISO 32000-2 §9.10.1). When the search itself could not run, \`totalMatches\` and \`matches\` are \`null\` rather than \`0\` and \`[]\`: "could not search" and "searched and found nothing" are different answers. \`scope.actualText\` says how structure-element /ActualText was looked up, as in read_text.
  When the cross-reference table could not be read and was rebuilt from the objects found in the file (for example the file is cut short), scope.crossReference is { status: "rebuilt", reason } and the result covers only the objects that are in the file. scope.crossReference is absent for a file read as written. When non-white-space bytes follow the last %%EOF marker, scope.afterEof gives { bytes, objects, reason } and the Markdown says so in one line: objects of 1 or more (N G obj found there) means an incremental update was probably cut short and this result is the revision before it. The item is absent when only white space follows.

  When more matches were found than maxResults, \`truncated\` is \`true\` and the JSON \`hint\` says how to get the rest (narrow \`pages\`, or raise maxResults).

Examples:
  - Search entire PDF: { filePath: "/path/to/doc.pdf", query: "digital signature" }
  - Search specific pages: { filePath: "/path/to/doc.pdf", query: "error", pages: "1-10" }`,
      inputSchema: SearchTextSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: SearchTextInput) => {
      // pages が無ければ全ページを回り、ファイル全体を読む（SPEC-READER-COMMON-ERRORS-009・011）
      if (params.pages === undefined) {
        const refused = await refuseIfWholeReadTooLarge(params.filePath);
        if (refused) return refused;
      }
      // 🔴 検索と観測は別々に失敗しうる。Promise.all に入れると、先に失敗した
      // ほうの理由だけが残り、もう片方の答えが捨てられる。
      const {
        text: search,
        observation,
        scope,
      } = await bothHalves(
        () => searchText(params.filePath, params.query, params.contextChars, params.pages),
        // #21: zero hits on a page whose characters do not convert to Unicode
        // is "not found in what could be read", not "not in the document".
        () => observeExtractability(params.filePath, params.pages),
      );

      if (!search.ok && !observation.ok) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(bothFailedError(search.error, observation.error), null, 2),
            },
          ],
          isError: true,
        };
      }

      const observations = observation.ok ? observation.value : [];
      const unsearchable = observations.filter((page) => page.state !== 'extracted');

      // SPEC-READER-ACTUAL-TEXT-004: /ActualText の表をどう作ったか
      if (search.ok) scope.actualText = search.value.actualText;
      // SPEC-READER-COMMON-ERRORS-018: 相互参照表を作り直して読んだことを書く
      const crossReference = await crossReferenceOfFile(params.filePath);
      if (crossReference) scope.crossReference = crossReference;
      // SPEC-READER-COMMON-ERRORS-020: 最後の %%EOF の後ろにバイトがあることを書く
      const afterEof = await afterEofOfFile(params.filePath);
      if (afterEof) scope.afterEof = afterEof;
      const allMatches = search.ok ? search.value.matches : null;
      const unresolvedPages = search.ok ? search.value.unresolvedPages : [];
      const unresolvedReason = search.ok ? search.value.unresolvedReason : undefined;

      const truncated = allMatches === null ? null : allMatches.length > params.maxResults;
      const matches = allMatches === null ? null : allMatches.slice(0, params.maxResults);

      const result: SearchResult = {
        scope,
        query: params.query,
        // 🔴 探せなかったときは null。0 と書くと「探して見つからなかった」になる。
        totalMatches: allMatches === null ? null : allMatches.length,
        matches,
        truncated,
        ...(unsearchable.length > 0 ? { unsearchablePages: unsearchable } : {}),
      };
      // SPEC-READER-RESPONSE-LIMIT-010: JSON にも続きの取り方を書く（Markdown は formatter が書く）
      if (truncated === true && allMatches !== null) {
        result.hint =
          `${allMatches.length} matches were found and the first ${params.maxResults} are returned. ` +
          `Pass pages to search a narrower page range, or raise maxResults (up to ${MAX_SEARCH_RESULTS}).`;
      }

      // #18 resolves /ActualText, so the blanket #15 warning no longer
      // applies — but the resolution can still be skipped. Keep saying so,
      // now only where it is actually true, and say which of the two reasons
      // it is: they call for different next steps, and pointing an encrypted
      // document at extract_structured_text would waste the caller's time
      // (that tool reads its replacement text from the same document as well).
      if (
        allMatches !== null &&
        allMatches.length === 0 &&
        unresolvedPages.length === 0 &&
        unsearchable.length > 0
      ) {
        result.note =
          `No matches. ${unsearchable.length} of the ${observations.length} page(s) searched ` +
          'do not yield text that can be converted to Unicode (ISO 32000-2 §9.10.1), so this ' +
          'result says the query was not found in what could be read — not that it is absent ' +
          'from the document. See the per-page states above.';
      } else if (allMatches !== null && allMatches.length === 0 && unresolvedPages.length > 0) {
        result.note =
          unresolvedReason === 'encrypted'
            ? 'No matches. This document is encrypted, so replacement text (/ActualText, ' +
              'ISO 32000-2 §14.9.4) could not be read: §7.6.2 encrypts strings and streams, ' +
              'and this server does not decrypt them. What was searched is the glyphs as ' +
              'drawn. No other tool here will do better — decrypt the file first if you ' +
              'need the replacement text.'
            : 'No matches. Replacement text (/ActualText, ISO 32000-2 §14.9.4) was resolved, ' +
              `except on page(s) ${unresolvedPages.join(', ')}, whose content stream could not ` +
              'be aligned with the extracted text. A Span-level replacement there would be ' +
              'invisible to this search — try extract_structured_text if the document is tagged.';
      }

      const text =
        params.responseFormat === ResponseFormat.JSON
          ? JSON.stringify(result, null, 2)
          : [...formatReadingScope(scope), '', formatSearchResultMarkdown(result)].join('\n');

      return {
        content: [{ type: 'text' as const, text }],
      };
    },
  );
}
