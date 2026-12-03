/**
 * PDF-specific utility functions.
 */

import { readFile, stat } from 'node:fs/promises';
import { MAX_FILE_SIZE_ENV, maxFileSizeBytes } from '../constants.js';
import { fileTooLargeError, PdfReaderError, validatePdfPath } from './error-handler.js';

/**
 * Read a PDF file into a Uint8Array with size validation.
 *
 * The whole file is read on every call, even when the caller asks for one page.
 * The limit comes from `PDF_READER_MAX_FILE_SIZE_MB` (SPEC-READER-COMMON-ERRORS-009).
 */
export async function readPdfFile(filePath: string): Promise<Uint8Array> {
  validatePdfPath(filePath);

  const fileStats = await stat(filePath);
  const limit = maxFileSizeBytes();
  if (fileStats.size > limit) {
    throw fileTooLargeError({
      subject: 'The file',
      sizeBytes: fileStats.size,
      limitBytes: limit,
      envVar: MAX_FILE_SIZE_ENV,
    });
  }

  const buffer = await readFile(filePath);
  return new Uint8Array(buffer);
}

/**
 * Get file size without reading the whole file.
 */
export async function getFileSize(filePath: string): Promise<number> {
  const fileStats = await stat(filePath);
  return fileStats.size;
}

/**
 * Parse a page range string like "1-5" or "3" into an array of 1-based page numbers.
 * Returns null if no range specified (meaning "all pages").
 */
export function parsePageRange(pages: string | undefined, totalPages: number): number[] | null {
  if (!pages) return null;

  const result: number[] = [];
  const parts = pages.split(',');

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (Number.isNaN(start) || Number.isNaN(end)) {
        throw new PdfReaderError(
          `Invalid page range: "${trimmed}"`,
          'INVALID_PAGE_RANGE',
          'Use format like "1-5", "3", or "1,3,5-7".',
        );
      }
      if (start < 1 || end > totalPages) {
        throw new PdfReaderError(
          `Page range "${trimmed}" is out of bounds (document has ${totalPages} pages)`,
          'INVALID_PAGE_RANGE',
          `Specify pages between 1 and ${totalPages}.`,
        );
      }
      for (let i = start; i <= end; i++) {
        result.push(i);
      }
    } else {
      const pageNum = parseInt(trimmed, 10);
      if (Number.isNaN(pageNum) || pageNum < 1 || pageNum > totalPages) {
        throw new PdfReaderError(
          `Invalid page number: ${trimmed} (document has ${totalPages} pages)`,
          'INVALID_PAGE_NUMBER',
          `Specify a page between 1 and ${totalPages}.`,
        );
      }
      result.push(pageNum);
    }
  }

  return [...new Set(result)].sort((a, b) => a - b);
}

/**
 * Resolve page numbers from a page range string.
 * If no range is specified, returns all pages [1..totalPages].
 */
export function resolvePageNumbers(pages: string | undefined, totalPages: number): number[] {
  return parsePageRange(pages, totalPages) ?? Array.from({ length: totalPages }, (_, i) => i + 1);
}
