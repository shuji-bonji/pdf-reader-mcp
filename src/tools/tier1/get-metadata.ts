/**
 * get_metadata - PDF metadata extraction.
 */
import type { McpServer } from '@modelcontextprotocol/server';
import { ResponseFormat } from '../../constants.js';
import { type GetMetadataInput, GetMetadataSchema } from '../../schemas/tier1.js';
import {
  getMetadataWithoutPdfjs,
  type MetadataWithoutPdfjs,
} from '../../services/metadata-without-pdfjs.js';
import { getMetadata } from '../../services/pdfjs-service.js';
import { toOutcome } from '../../services/reading-scope.js';
import {
  fileNotesOf,
  markdownWithFileNotes,
  withFileNotes,
} from '../../services/recover-service.js';
import type { PdfMetadata } from '../../types.js';
import { handleStructuredError } from '../../utils/error-handler.js';
import { formatMetadataMarkdown } from '../../utils/formatter.js';

export function registerGetMetadata(server: McpServer): void {
  server.registerTool(
    'get_metadata',
    {
      title: 'Get PDF Metadata',
      description: `Extract metadata from a PDF document including title, author, creation date, page count, PDF version, and structural information.

Args:
  - filePath (string): Path to a local PDF file (absolute, or relative to the input / output folders)
  - responseFormat ('markdown' | 'json'): Output format (default: 'markdown')

Cut or damaged files: when the cross-reference table could not be read and was rebuilt from the objects found in the file, scope.crossReference is { status: "rebuilt", reason }, and the result covers only the objects that are in the file. When non-white-space bytes follow the last %EOF marker, scope.afterEof is { bytes, objects, reason }; objects of 1 or more means an incremental update was probably cut short, and the result is the revision before it. Neither item is present for a file that was read as written. The Markdown response has one line for each.

When pdf.js cannot open the file but the catalog can still be read without it, the fields are read from the document information dictionary, the catalog and the XMP stream directly, and scope.documentOpen is { status: "failed", code, reason }. isLinearized and hasSignatures are then null (not read — not "false"), and pageCount is null when the page tree could not be walked to the end. When the catalog cannot be read, the error is INVALID_PDF as before.

Returns:
  Metadata including: title, author, subject, keywords, creator, producer, creation/modification dates, page count, PDF version, linearized/encrypted/tagged/signature flags, file size.

  The eight document-level fields are read from both the document information dictionary (ISO 32000-2 §14.3.3) and the XMP metadata stream (§14.3.2: dc:title, dc:creator, dc:description, pdf:Keywords, xmp:CreatorTool, pdf:Producer, xmp:CreateDate, xmp:ModifyDate). When both hold a value, PDF 2.0 and later use the XMP value (§14.3.3 deprecates the dictionary for this in PDF 2.0) and earlier versions use the dictionary — except the two dates, which use the dictionary in every version: §14.3.3 does not deprecate CreationDate and ModDate, and §14.5 compares PieceInfo's LastModified with the dictionary's ModDate. Values are returned as written: dictionary dates look like "D:20260915100000+09'00'", XMP dates like "2026-09-15T10:00:00+09:00".
  metadataSources names the source of each field ("info", "xmp" or null). metadataConflicts lists fields where the two sources differ (dates compared as instants) — this server does not say which one is right. xmpMetadata says whether the stream was read, is absent, or is present but could not be read; "could not be read" is not "absent".

Examples:
  - Get document properties for cataloging
  - Check if a PDF is tagged (accessibility)
  - Verify PDF version compatibility`,
      inputSchema: GetMetadataSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (params: GetMetadataInput) => {
      try {
        const notes = await fileNotesOf(params.filePath);
        let read: PdfMetadata | MetadataWithoutPdfjs;
        let openFailure: string | null = null;
        try {
          read = await getMetadata(params.filePath);
        } catch (error) {
          // SPEC-READER-GET-METADATA-004: pdf.js が開けなくても、カタログを読めれば読めた項目を返す
          const structured = handleStructuredError(error);
          if (structured.code !== 'INVALID_PDF') throw error;
          const fallback = await getMetadataWithoutPdfjs(params.filePath, toOutcome(error));
          if (fallback === null) throw error;
          read = fallback;
          openFailure = fallback.scope.documentOpen.reason;
        }
        const metadata = withFileNotes(read, notes);

        const text =
          params.responseFormat === ResponseFormat.JSON
            ? JSON.stringify(metadata, null, 2)
            : markdownWithFileNotes(
                formatMetadataMarkdown(metadata as PdfMetadata) +
                  (openFailure !== null
                    ? `\n\n> pdf.js could not open this file (${openFailure}). The values above were read from the rebuilt cross-reference table. Linearized and Has Signatures were not read, and Page Count is omitted when the page tree could not be walked to the end.`
                    : ''),
                notes,
              );

        return {
          content: [{ type: 'text' as const, text }],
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
