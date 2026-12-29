/**
 * Tests for src/errors.ts and handleStructuredError() in src/utils/error-handler.ts
 *
 * houki-hub family-compatible 構造化エラー応答のテスト。
 */

import { describe, expect, it } from 'vitest';
import { isLawServiceError, makeError, NEXT_ACTIONS } from '../../src/errors.js';
import { handleStructuredError, PdfReaderError } from '../../src/utils/error-handler.js';

describe('makeError', () => {
  it('should create a minimal error with just code and message', () => {
    const err = makeError('INVALID_PDF', 'Bad PDF');
    // retryable は code から決まり、常に付く（SPEC-READER-COMMON-ERRORS-004）
    expect(err).toEqual({ error: 'Bad PDF', code: 'INVALID_PDF', retryable: false });
  });

  it('should include optional fields when provided', () => {
    const err = makeError('SOURCE_TIMEOUT', 'timeout', {
      hint: 'try again',
      next_actions: [NEXT_ACTIONS.retryLater()],
      detail: { url: 'https://example.com', cause: 'AbortError' },
    });
    expect(err.hint).toBe('try again');
    expect(err.retryable).toBe(true);
    expect(err.next_actions).toHaveLength(1);
    expect(err.next_actions?.[0].action).toBe('retry_later');
    expect(err.detail?.url).toBe('https://example.com');
  });

  it('should omit empty next_actions array', () => {
    const err = makeError('INVALID_PDF', 'x', { next_actions: [] });
    expect(err.next_actions).toBeUndefined();
  });
});

describe('isLawServiceError', () => {
  it('should return true for valid LawServiceError', () => {
    expect(isLawServiceError(makeError('INVALID_PDF', 'x'))).toBe(true);
  });

  it('should return false for plain objects', () => {
    expect(isLawServiceError({ error: 'x' })).toBe(false);
    expect(isLawServiceError({ code: 'x' })).toBe(false);
    expect(isLawServiceError(null)).toBe(false);
    expect(isLawServiceError('string')).toBe(false);
    expect(isLawServiceError(undefined)).toBe(false);
  });
});

describe('NEXT_ACTIONS presets', () => {
  it('checkFilePath includes filePath example when provided', () => {
    const a = NEXT_ACTIONS.checkFilePath('/foo.pdf');
    expect(a.action).toBe('verify_file_path');
    expect(a.example).toEqual({ filePath: '/foo.pdf' });
  });

  it('checkFilePath omits example when not provided', () => {
    const a = NEXT_ACTIONS.checkFilePath();
    expect(a.action).toBe('verify_file_path');
    expect(a.example).toBeUndefined();
  });

  it('raiseSizeLimit names the variable and a value that is enough (#56)', () => {
    const a = NEXT_ACTIONS.raiseSizeLimit('PDF_READER_MAX_FILE_SIZE_MB', 54);
    expect(a.action).toBe('raise_size_limit');
    expect(a.example).toEqual({ env: { PDF_READER_MAX_FILE_SIZE_MB: '54' } });
    expect(NEXT_ACTIONS.raiseSizeLimit().example).toBeUndefined();
  });

  it('retryLater returns correct action', () => {
    expect(NEXT_ACTIONS.retryLater().action).toBe('retry_later');
  });
});

describe('handleStructuredError - PdfReaderError mapping', () => {
  it('maps legacy MISSING_PATH to INVALID_ARGUMENT', () => {
    const err = handleStructuredError(
      new PdfReaderError('File path is required.', 'MISSING_PATH', 'Provide a path.'),
    );
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.error).toBe('File path is required.');
    expect(err.hint).toBe('Provide a path.');
    expect(err.next_actions?.[0].action).toBe('verify_file_path');
  });

  it('maps legacy INVALID_URL to INVALID_ARGUMENT with checkUrl', () => {
    const err = handleStructuredError(
      new PdfReaderError('Invalid URL', 'INVALID_URL', 'Use HTTP/HTTPS'),
    );
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.next_actions?.[0].action).toBe('verify_url');
  });

  it('maps legacy FILE_TOO_LARGE to FILE_TOO_LARGE', () => {
    const err = handleStructuredError(new PdfReaderError('Too big', 'FILE_TOO_LARGE'));
    expect(err.code).toBe('FILE_TOO_LARGE');
    expect(err.next_actions?.[0].action).toBe('raise_size_limit');
  });

  it('maps legacy FETCH_FAILED to SOURCE_API_ERROR', () => {
    const err = handleStructuredError(new PdfReaderError('HTTP 500', 'FETCH_FAILED'));
    expect(err.code).toBe('SOURCE_API_ERROR');
    // SOURCE_API_ERROR は retryable: false なので、同じ URL への再試行は勧めない
    // （2026-11-05 決定。SPEC-READER-COMMON-ERRORS-005）
    expect(err.retryable).toBe(false);
    expect(err.next_actions?.map((a) => a.action)).toEqual(['verify_url']);
  });

  it('maps unknown legacy code to INTERNAL_ERROR', () => {
    const err = handleStructuredError(new PdfReaderError('weird', 'NEVER_SEEN_BEFORE'));
    expect(err.code).toBe('INTERNAL_ERROR');
  });

  it('uses familyCode directly when provided', () => {
    const e = new PdfReaderError(
      'msg',
      'LEGACY',
      undefined,
      'ENCRYPTED_PDF',
      [NEXT_ACTIONS.retryLater()],
      { url: 'https://x' },
    );
    const err = handleStructuredError(e);
    expect(err.code).toBe('ENCRYPTED_PDF');
    expect(err.retryable).toBe(false);
    expect(err.detail?.url).toBe('https://x');
    expect(err.next_actions?.[0].action).toBe('retry_later');
  });
});

describe('handleStructuredError - inference from generic Error', () => {
  it('infers DOC_NOT_FOUND from ENOENT', () => {
    const err = handleStructuredError(new Error('ENOENT: no such file or directory'));
    expect(err.code).toBe('DOC_NOT_FOUND');
    expect(err.error).toBe('File not found.');
    expect(err.next_actions?.[0].action).toBe('verify_file_path');
  });

  it('infers INVALID_ARGUMENT from an EACCES message that carries no errno code (#49)', () => {
    // 0.20.x は INTERNAL_ERROR だった。権限が無いのはサーバーの故障ではない
    // （SPEC-READER-COMMON-ERRORS-008）。Node の例外は `code` で先に分けるので、
    // ここは `code` を持たない例外の経路
    const err = handleStructuredError(new Error('EACCES: permission denied'));
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.retryable).toBe(true);
    expect(err.detail?.reason).toBe('PERMISSION_DENIED');
  });

  it('infers INVALID_PDF from "Invalid PDF"', () => {
    const err = handleStructuredError(new Error('Invalid PDF structure'));
    expect(err.code).toBe('INVALID_PDF');
    expect(err.next_actions?.[0].action).toBe('inspect_structure');
  });

  it('infers ENCRYPTED_PDF from "password"', () => {
    const err = handleStructuredError(new Error('password required'));
    expect(err.code).toBe('ENCRYPTED_PDF');
  });

  it('infers FILE_TOO_LARGE from "too large"', () => {
    const err = handleStructuredError(new Error('file too large'));
    expect(err.code).toBe('FILE_TOO_LARGE');
    expect(err.next_actions?.[0].action).toBe('raise_size_limit');
    // 大きさも上限も分からない経路なので、数字を書かない（#56）
    expect(err.error).not.toMatch(/50/);
    expect(JSON.stringify(err)).not.toContain('split_pdf');
  });

  it('infers SOURCE_UNAVAILABLE from ECONNREFUSED', () => {
    const err = handleStructuredError(new Error('connect ECONNREFUSED 127.0.0.1:80'));
    expect(err.code).toBe('SOURCE_UNAVAILABLE');
    expect(err.retryable).toBe(true);
  });

  it('infers SOURCE_TIMEOUT from AbortError', () => {
    const err = handleStructuredError(new Error('AbortError: signal is aborted'));
    expect(err.code).toBe('SOURCE_TIMEOUT');
    expect(err.retryable).toBe(true);
  });

  it('classifies InvalidPDFException by its name, whatever its message (#40)', () => {
    const e = new Error('The PDF file is empty, i.e. its size is zero bytes.');
    e.name = 'InvalidPDFException';
    expect(handleStructuredError(e).code).toBe('INVALID_PDF');
  });

  it('classifies PasswordException by its name', () => {
    const e = new Error('No password given');
    e.name = 'PasswordException';
    expect(handleStructuredError(e).code).toBe('ENCRYPTED_PDF');
  });

  // #156: get_page_count・get_metadata にも「its text could not be extracted」と返していた
  it('the ENCRYPTED_PDF sentence does not name what the tool was reading', () => {
    const e = new Error('No password given');
    e.name = 'PasswordException';
    const { error } = handleStructuredError(e);
    expect(error).toMatch(/key could not be derived/);
    expect(error).not.toMatch(/text could not be extracted/);
  });

  it('classifies the renderer messages, which carry no name (#40)', () => {
    expect(handleStructuredError(new Error('File not in PDF format or corrupted')).code).toBe(
      'INVALID_PDF',
    );
    expect(handleStructuredError(new Error('Password required or incorrect password')).code).toBe(
      'ENCRYPTED_PDF',
    );
    expect(handleStructuredError(new Error('Unsupported security scheme')).code).toBe(
      'ENCRYPTED_PDF',
    );
  });

  it('falls back to INTERNAL_ERROR for unrecognized Error', () => {
    const err = handleStructuredError(new Error('something weird happened'));
    expect(err.code).toBe('INTERNAL_ERROR');
    expect(err.error).toBe('something weird happened');
  });

  it('falls back to INTERNAL_ERROR for non-Error values', () => {
    const err = handleStructuredError('plain string');
    expect(err.code).toBe('INTERNAL_ERROR');
    expect(err.error).toContain('plain string');
  });
});

describe('handleStructuredError - shape compliance', () => {
  it('produces output that satisfies isLawServiceError', () => {
    const err = handleStructuredError(new Error('Invalid PDF'));
    expect(isLawServiceError(err)).toBe(true);
  });

  it('JSON-stringifies cleanly (no circular refs)', () => {
    const err = handleStructuredError(new Error('ENOENT: missing'));
    expect(() => JSON.stringify(err)).not.toThrow();
    const parsed = JSON.parse(JSON.stringify(err));
    expect(parsed.code).toBe('DOC_NOT_FOUND');
    expect(parsed.next_actions?.[0].action).toBe('verify_file_path');
  });
});
