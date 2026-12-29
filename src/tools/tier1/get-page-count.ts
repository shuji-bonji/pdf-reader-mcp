/**
 * get_page_count - Lightweight page count retrieval.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { asDict, get, integerOf, refKey, resolved, tryResolve } from '@normativepdf/recover';
import { type CosObject, type PdfDocument, readPageTree } from 'normativepdf';
import { ResponseFormat } from '../../constants.js';
import { type GetPageCountInput, GetPageCountSchema } from '../../schemas/tier1.js';
import { loadDocument } from '../../services/pdfjs-service.js';
import { type PartOutcome, toOutcome } from '../../services/reading-scope.js';
import {
  fileNotesOf,
  lockedOut,
  openPdf,
  readCatalog,
  withFileNotes,
} from '../../services/recover-service.js';
import {
  ENCRYPTED_PDF_HINT,
  handleStructuredError,
  PdfReaderError,
} from '../../utils/error-handler.js';

/** `get_page_count` の JSON の射程（SPEC-READER-GET-PAGE-COUNT-002）。 */
export interface PageCountScope {
  /** 根のページ木の節点の `/Count`（ISO 32000-2 §7.7.3.2）。読めなければ null。 */
  declaredCount: number | null;
  /** ページ木をたどって届いた葉の数。たどれなければ null。 */
  pagesReached: number | null;
  /** ページ木をたどれたか。 */
  pageTree: PartOutcome;
  /**
   * `pageCount` がどちらの読み方の数か（SPEC-READER-GET-PAGE-COUNT-003）。
   * `pdfjs` は pdf.js の `numPages`、`page-tree` はページの木をたどって届いた葉の数
   * （pdf.js がファイルを開けなかったとき）。
   */
  pageCountSource?: 'pdfjs' | 'page-tree';
}

/**
 * ページの木の `/Kids` が指す先に、ファイルに無いか読めないオブジェクトがあるか。
 *
 * `readPageTree` は、読めない子を数えずに先へ進む。届いた葉の数だけを見ると、
 * 子が欠けた木の数を「ページ数」として返してしまう（SPEC-READER-GET-PAGE-COUNT-003 は、
 * 最後までたどれたときだけ数を返すと決めている）。
 */
async function pageTreeHasUnreadableKid(
  doc: PdfDocument,
  pages: CosObject | undefined,
): Promise<boolean> {
  const seen = new Set<string>();
  const stack: Array<CosObject | undefined> = [pages];
  while (stack.length > 0) {
    const raw = stack.pop();
    if (raw === undefined) return true;
    if (raw.kind === 'ref') {
      const key = refKey(raw);
      if (seen.has(key)) continue; // 2 度目の参照は readPageTree も降りない
      seen.add(key);
    }
    const lookup = await tryResolve(doc, raw);
    const node = asDict(lookup.value);
    if (lookup.unreadable || node === null) return true;
    const kids = await tryResolve(doc, get(node, 'Kids'));
    if (kids.unreadable) return true;
    if (kids.value?.kind === 'array') stack.push(...kids.value.items);
  }
  return false;
}

/**
 * pdf.js がファイルを開けなかったときに、ページの木からページ数を読む
 * （SPEC-READER-GET-PAGE-COUNT-003、#155）。
 *
 * カタログを読めない・鍵を導けないときは null を返す（呼んだ側が元のエラーを返す）。
 * ページの木を最後までたどれなかったときは `pageCount: null`。
 */
export async function pageCountWithoutPdfjs(
  filePath: string,
): Promise<{ pageCount: number | null; scope: PageCountScope } | null> {
  let doc: PdfDocument;
  try {
    const opened = await openPdf(filePath);
    if (lockedOut(opened.scope)) return null;
    doc = opened.doc;
  } catch {
    return null;
  }
  const { catalog, unreadable } = await readCatalog(doc);
  if (unreadable || catalog === null) return null;
  const scope = await readPageCountScope(filePath);
  const complete =
    scope.pageTree.status === 'read' &&
    scope.pagesReached !== null &&
    !(await pageTreeHasUnreadableKid(doc, get(catalog, 'Pages')));
  if (!complete && scope.pageTree.status === 'read') {
    scope.pageTree = {
      status: 'failed',
      code: 'INVALID_PDF',
      reason:
        'The page tree could not be walked to the end: an object that /Kids refers to is not in the file or could not be read (ISO 32000-2 §7.7.3).',
    };
  }
  return {
    pageCount: complete ? scope.pagesReached : null,
    scope: { ...scope, pageCountSource: 'page-tree' },
  };
}

/**
 * `/Count` の宣言と、ページ木をたどった結果を読む。
 *
 * 🔴 ページ数は pdfjs の `numPages`（主に `/Count`）で、ほかのツールの `pages` の検査も
 * 同じ数を使う。`/Count` は書き手の宣言で（R-7.7.3.2-8 は書き手に一致を求めている）、
 * 実際の葉の数と違うことがある。どちらの数なのかを応答から分かるようにする。
 * 読めなかった値を 0 にしない —— 0 は「ページが無いと観測した」と読める。
 */
async function readPageCountScope(filePath: string): Promise<PageCountScope> {
  try {
    const { doc, scope } = await openPdf(filePath);
    if (lockedOut(scope)) {
      return {
        declaredCount: null,
        pagesReached: null,
        pageTree: toOutcome(
          new PdfReaderError(
            'The page tree could not be read: the key could not be derived.',
            'ENCRYPTED_PDF',
            ENCRYPTED_PDF_HINT,
            'ENCRYPTED_PDF',
          ),
        ),
      };
    }
    const catalog = asDict(await doc.getCatalog().catch(() => null));
    const root = asDict(await resolved(doc, get(catalog, 'Pages')));
    const declared = integerOf(await resolved(doc, get(root, 'Count')));
    const tree = await readPageTree(doc);
    if (!tree.reached) {
      return {
        declaredCount: declared ?? null,
        pagesReached: null,
        pageTree: toOutcome(
          new PdfReaderError(
            'The page tree could not be reached from the catalog (ISO 32000-2 §7.7.3).',
            'PAGE_TREE_UNREACHED',
            undefined,
            'INVALID_PDF',
          ),
        ),
      };
    }
    return {
      declaredCount: declared ?? null,
      pagesReached: tree.pages.length,
      pageTree: { status: 'read' },
    };
  } catch (error) {
    return { declaredCount: null, pagesReached: null, pageTree: toOutcome(error) };
  }
}

export function registerGetPageCount(server: McpServer): void {
  server.registerTool(
    'get_page_count',
    {
      title: 'Get PDF Page Count',
      description: `Get the total number of pages in a PDF document.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

This is a lightweight operation that only reads the PDF header, not the full content.

When pdf.js cannot open the file but the catalog can still be read without it, the page tree (ISO 32000-2 §7.7.3) is walked instead and the number of leaves reached is returned. In JSON, scope.pageCountSource is "page-tree" for that case and "pdfjs" otherwise. When the page tree cannot be walked to the end, the call still succeeds and pageCount is null (not 0); the response is then JSON in either format. When the catalog cannot be read, the error is INVALID_PDF as before.

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. Both are written in the JSON response only; the default response stays the bare number.

Returns:
  markdown (default) — the page count as a bare number, e.g. "126". This is the number the
  pages arguments of the other tools are checked against.
  json — { pageCount, scope }. scope.declaredCount is the /Count the root page tree node
  declares (ISO 32000-2 §7.7.3.2), scope.pagesReached is the number of pages reached by
  walking the page tree, and scope.pageTree says whether that walk could be done. The two
  numbers can differ in a file whose writer got /Count wrong; this server reports both and
  does not judge which is right. A value that could not be read is null, not 0.

Examples:
  - Quick check before deciding which pages to extract
  - Validate a PDF file is readable`,
      inputSchema: GetPageCountSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: GetPageCountInput) => {
      try {
        let count: number | null;
        let fallback: PageCountScope | null = null;
        try {
          const doc = await loadDocument(params.filePath);
          try {
            count = doc.numPages;
          } finally {
            await doc.destroy();
          }
        } catch (error) {
          // SPEC-READER-GET-PAGE-COUNT-003: pdf.js が開けなくても、ページの木を読めれば数を返す
          if (handleStructuredError(error).code !== 'INVALID_PDF') throw error;
          const read = await pageCountWithoutPdfjs(params.filePath);
          if (read === null) throw error;
          count = read.pageCount;
          fallback = read.scope;
        }
        // 既定は数値だけ（互換。SPEC-READER-GET-PAGE-COUNT-001）。数を決められなかったときだけ、
        // 理由を返すために JSON の形にする
        if (params.responseFormat !== ResponseFormat.JSON && count !== null) {
          return { content: [{ type: 'text' as const, text: String(count) }] };
        }
        const { scope } = withFileNotes(
          {
            scope: fallback ?? {
              ...(await readPageCountScope(params.filePath)),
              pageCountSource: 'pdfjs' as const,
            },
          },
          await fileNotesOf(params.filePath),
        );
        return {
          content: [
            { type: 'text' as const, text: JSON.stringify({ pageCount: count, scope }, null, 2) },
          ],
        };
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
