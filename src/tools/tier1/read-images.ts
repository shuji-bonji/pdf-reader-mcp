/**
 * read_images - Extract images from PDF pages as PNG or JPEG (#22).
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { MAX_IMAGE_RESPONSE_BYTES } from '../../constants.js';
import { type ReadImagesInput, ReadImagesSchema } from '../../schemas/tier1.js';
import { extractImages } from '../../services/pdfjs-service.js';
import { fileNoteLines, fileNotesOf } from '../../services/recover-service.js';
import { handleStructuredError } from '../../utils/error-handler.js';

export function registerReadImages(server: McpServer): void {
  server.registerTool(
    'read_images',
    {
      title: 'Read PDF Images',
      description: `Extract embedded images from a PDF document as PNG or JPEG files.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - pages (string, optional): Page range. Format: "1-5", "3", or "1,3,5-7". **Omitting it means ALL pages** — on an image-heavy document that exhausts the byte budget immediately. Name the pages you need.
  - format ('png' | 'jpeg', optional): Output encoding. Default 'png' (lossless). 'jpeg' is smaller and composites alpha over white.
  - quality (1-100, optional): JPEG quality. Ignored for PNG.
  - maxWidth (number, optional): Downscale images wider than this (area average). Never enlarges.
  - maxHeight (number, optional): Downscale images taller than this.

Each image is returned as an MCP image content block, so a vision-capable model can look at it directly. A text block lists the metadata for all of them (page, index, size in the file, size returned, colour space, encoded bytes).

These are the image XObjects the page draws, not a picture of the page. A page whose content is vector drawing, or whose text is what you want to see, is not covered by this tool.

Response size is bounded: at most ${(MAX_IMAGE_RESPONSE_BYTES / (1024 * 1024)).toFixed(0)} MB of encoded image data per call. Images beyond the budget are named in the text block with the reason and are not returned — nothing is dropped silently. A 200 dpi A4 scan is ~11.6 MB of pixels on its own, so pass \`pages\`, \`maxWidth\` or \`maxHeight\` when working with scans.

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. This tool has no JSON response: each is one line at the start of the text part.

Returns:
  A text block with the metadata table and any omissions, then one image content block per returned image.

Examples:
  - Extract all images: { filePath: "/path/to/doc.pdf" }
  - A scanned page, small enough to look at: { filePath: "/path/to/scan.pdf", pages: "1", maxWidth: 1200, format: "jpeg" }`,
      inputSchema: ReadImagesSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: ReadImagesInput) => {
      try {
        const result = await extractImages(params.filePath, params.pages, {
          format: params.format,
          quality: params.quality,
          maxWidth: params.maxWidth,
          maxHeight: params.maxHeight,
        });

        // 切れたファイルを読んだことは、文字の部分の最初に書く（SPEC-READER-COMMON-ERRORS-022・023）
        const noteLines = fileNoteLines(await fileNotesOf(params.filePath));
        const notes = noteLines.length > 0 ? [...noteLines, ''] : [];

        if (result.extractedCount === 0) {
          const lines: string[] = [...notes];
          if (result.detectedCount === 0) {
            lines.push('No images found in the specified pages.');
          } else {
            lines.push(`${result.detectedCount} image(s) detected in the PDF.`);
            if (result.skippedCount > 0) {
              // Don't guess at a cause. The previous wording blamed "an
              // encoding format that is not directly accessible", which was
              // reported even for ordinary images pdfjs decodes perfectly —
              // the real cause was a bug in this server, and the confident
              // explanation made it look like a property of the file.
              lines.push(
                `${result.skippedCount} could not be decoded. This can happen with image types ` +
                  'pdf.js does not decode outside a rendering context (for example some masks ' +
                  'and JPX/JBIG2 streams).',
              );
            }
            for (const omitted of result.omitted) {
              lines.push(
                `- page ${omitted.page}, image ${omitted.index} ` +
                  `(${omitted.sourceWidth}×${omitted.sourceHeight}): ${omitted.reason}`,
              );
            }
          }
          return { content: [{ type: 'text' as const, text: lines.join('\n') }] };
        }

        const lines: string[] = [
          ...notes,
          `Returning ${result.extractedCount} image(s), ` +
            `${result.totalEncodedBytes.toLocaleString()} bytes encoded.`,
          '',
          '| Page | Index | In file | Returned | Colour space | Bits | Type | Bytes |',
          '|---|---|---|---|---|---|---|---|',
        ];
        for (const image of result.images) {
          const returnedSize = image.downscaled
            ? `${image.width}×${image.height} (downscaled)`
            : `${image.width}×${image.height}`;
          lines.push(
            `| ${image.page} | ${image.index} | ${image.sourceWidth}×${image.sourceHeight} | ` +
              `${returnedSize} | ${image.colorSpace} | ${image.bitsPerComponent} | ` +
              `${image.mimeType} | ${image.encodedBytes.toLocaleString()} |`,
          );
        }

        if (result.skippedCount > 0) {
          lines.push('', `${result.skippedCount} further image(s) could not be decoded by pdf.js.`);
        }
        if (result.omitted.length > 0) {
          lines.push('', '## Not returned', '');
          for (const omitted of result.omitted) {
            lines.push(
              `- page ${omitted.page}, image ${omitted.index} ` +
                `(${omitted.sourceWidth}×${omitted.sourceHeight}): ${omitted.reason}`,
            );
          }
        }

        return {
          content: [
            { type: 'text' as const, text: lines.join('\n') },
            ...result.images.map((image) => ({
              type: 'image' as const,
              data: image.dataBase64,
              mimeType: image.mimeType,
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
