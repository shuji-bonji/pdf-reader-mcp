/**
 * Common Zod schemas shared across tools.
 */

import { z } from 'zod';
import { ResponseFormat } from '../constants.js';

/** File path parameter for local PDF files */
export const FilePathSchema = z
  .string()
  .min(1, 'File path is required')
  .describe(
    'Path to a local PDF file: absolute, or relative to the input folders / output folder set when the server was started (e.g., "contracts/signed.pdf")',
  );

/** Optional page range parameter */
export const PagesSchema = z
  .string()
  .optional()
  .describe('Page range to process. Format: "1-5", "3", or "1,3,5-7". Omit for all pages.');

/** Response format parameter */
export const ResponseFormatSchema = z
  .enum(ResponseFormat)
  .default(ResponseFormat.MARKDOWN)
  .describe('Output format: "markdown" for human-readable, "json" for structured data');

/** URL parameter for remote PDFs */
export const UrlSchema = z
  .url('Must be a valid URL')
  .describe('URL pointing to a PDF file (HTTP or HTTPS)');

/**
 * Consent to read one file over the size limit in this call only
 * (SPEC-READER-COMMON-ERRORS-014). Up to the ceiling `PDF_READER_MAX_FILE_SIZE_CEILING_MB`.
 */
export const AllowLargeFileSchema = z
  .boolean()
  .optional()
  .describe(
    'true reads a file over the size limit (PDF_READER_MAX_FILE_SIZE_MB) in this call only, up to the ceiling (PDF_READER_MAX_FILE_SIZE_CEILING_MB, default 1024 MiB). Memory grows with the file. Ask the user first. Default false.',
  );
