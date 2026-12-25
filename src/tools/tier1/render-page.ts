/**
 * render_page - Rasterise PDF pages to PNG or JPEG (#23).
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { MAX_IMAGE_RESPONSE_BYTES } from '../../constants.js';
import { type RenderPageInput, RenderPageSchema } from '../../schemas/tier1.js';
import {
  DEFAULT_RENDER_DPI,
  rendererAvailable,
  rendererNotAvailableError,
  renderPages,
} from '../../services/page-renderer.js';
import { fileNoteLines, fileNotesOf } from '../../services/recover-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatPageList } from '../../utils/formatter.js';

export function registerRenderPage(server: McpServer): void {
  server.registerTool(
    'render_page',
    {
      title: 'Render PDF Page',
      description: `Rasterise pages of a PDF to PNG or JPEG images, returned as MCP image content blocks.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, REQUIRED): Page range: "1-3", "5", "1,3,5-7".
  - dpi (36-600, optional): Density, default ${DEFAULT_RENDER_DPI}. 150 reads well; 300 for small print.
  - maxWidth (number, optional): Pixel-width cap; wins over dpi when smaller.
  - format ('png' | 'jpeg', optional): Default 'png'. 'jpeg' is usually right for scans.
  - quality (1-100, optional): JPEG quality.

This is the tool for documents whose text cannot be read as text: pages \`read_text\` reports as \`no_text_layer\` or \`not_extractable\`, vector drawings, forms, handwriting, stamps. It draws the PAGE — everything on it — where \`read_images\` only extracts the image XObjects a page happens to embed. Form fields and other annotations are drawn from their appearance streams (/AP); an annotation without one is not drawn. Document JavaScript is never run.

Rendering uses PDFium compiled to WebAssembly (optional dependency \`@hyzyla/pdfium\`). Note this is a different engine from the pdf.js this server reads text with; where their behaviour on a damaged file differs, neither output is evidence about the other. If the dependency is not installed, this tool says so and every other tool works normally.

\`pages\` is required — rendering is the most expensive operation here, and "all pages" of a large scan should be a decision, not a default. The response carries at most ${(MAX_IMAGE_RESPONSE_BYTES / (1024 * 1024)).toFixed(0)} MB of encoded images; pages past the budget are named with the reason, not dropped.

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. This tool has no JSON response: each is one line in the "Scope of this reading" section.

Returns:
  A text block that starts with "## Scope of this reading" (the pages requested, the pages rendered, and each page not rendered with the reason — present even when every page was rendered), then per-page metadata (point size, pixel size, effective dpi, bytes) and any omissions, then one image content block per rendered page.

Rasterising a page can take unbounded time — a function-based shading (ISO 32000-2 §8.7.4.5.2) evaluates its function for every pixel, and a PostScript calculator function (§7.10.5) has no length limit in the clause. Each page therefore gets 20 seconds (\`PDF_READER_RENDER_TIMEOUT_MS\` overrides it); the rendering runs off the main thread, so a page that does not finish is stopped and named in the omissions rather than taking the server down with it. The pages rendered before it are still returned, and the pages after it are reported separately as not attempted — "could not be rendered" and "never started" are different answers.

A rendered page is not proof that everything on it was drawn. The renderer may skip a tiling pattern (ISO 32000-2 §8.7.3.1) whose cell is so small that filling the area would take an extremely large number of tiles: the page is returned as rendered, with that area left unpainted, and nothing in the response says so. Measured: a pattern with \`/YStep\` 0.01 over a 500-point square was drawn, one with 0.001 or smaller was not. When a page looks emptier than its content suggests, inspect its resources with \`inspect_structure\` or \`locate_objects\`.

Examples:
  - A scanned page: { filePath: "/path/to/scan.pdf", pages: "1", format: "jpeg" }
  - A diagram at high detail: { filePath: "/path/to/doc.pdf", pages: "3", dpi: 300 }`,
      inputSchema: RenderPageSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: RenderPageInput) => {
      try {
        if (!(await rendererAvailable())) {
          // 平文ではなく §2.3 の形で返す（SPEC-READER-COMMON-ERRORS-001・002）
          const err = handleStructuredError(rendererNotAvailableError());
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(err, null, 2) }],
            isError: true,
          };
        }

        const result = await renderPages(params.filePath, params.pages, {
          dpi: params.dpi,
          maxWidth: params.maxWidth,
          format: params.format,
          quality: params.quality,
        });

        // 射程は表より前に、全ページを描画できたときも出す（SPEC-READER-RENDER-PAGE-002）。
        // 見出しは family でそろえてある（formatScopeLines と同じ）。
        const rendered = result.pages.map((p) => p.page);
        const lines: string[] = [
          '## Scope of this reading',
          '',
          `- Pages requested: ${result.requested.length > 0 ? formatPageList(result.requested) : 'none'}`,
          `- Pages rendered: ${rendered.length > 0 ? formatPageList(rendered) : 'none'}`,
          ...(result.omitted.length > 0
            ? result.omitted.map((o) => `- Page ${o.page}: NOT DONE — ${o.reason}`)
            : ['- Pages not rendered: none']),
          // 切れたファイルを読んだことは、射程の節の中に書く（SPEC-READER-COMMON-ERRORS-022・023）
          ...fileNoteLines(await fileNotesOf(params.filePath)),
          '',
        ];
        if (result.pages.length === 0) {
          lines.push('No pages were rendered.');
        } else {
          lines.push(
            `Rendered ${result.pages.length} page(s), ` +
              `${result.totalEncodedBytes.toLocaleString()} bytes encoded.`,
            '',
            '| Page | Size (pt) | Rendered (px) | Effective dpi | Type | Bytes |',
            '|---|---|---|---|---|---|',
          );
          for (const page of result.pages) {
            lines.push(
              `| ${page.page} | ${page.pointWidth}×${page.pointHeight} | ` +
                `${page.width}×${page.height} | ${page.effectiveDpi} | ${page.mimeType} | ` +
                `${page.encodedBytes.toLocaleString()} |`,
            );
          }
        }
        if (result.omitted.length > 0) {
          lines.push('', '## Not rendered', '');
          for (const omitted of result.omitted) {
            lines.push(`- page ${omitted.page}: ${omitted.reason}`);
          }
        }

        return {
          content: [
            { type: 'text' as const, text: lines.join('\n') },
            ...result.pages.map((page) => ({
              type: 'image' as const,
              data: page.dataBase64,
              mimeType: page.mimeType,
            })),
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
