/**
 * 24 - 読めなかったことを「無い」「故障」と答えない（#49・#50）
 *
 * - openspec/changes/filesystem-errors-are-arguments（#49）: 読み取り権限の無いファイルを
 *   INTERNAL_ERROR で返していた。ファイルシステムのエラーは INVALID_ARGUMENT にする
 * - openspec/changes/catalog-unreadable-is-not-absent（#50）: catalog を読めない文書で
 *   `getCatalog().catch(() => null)` が失敗を null に畳み、「タグが無い」と答えていた
 */

import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { PDFDocument, PDFRef } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { HALVES_SPECIMENS } from './halves-specimens.js';

let client: Client;

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

async function call(
  name: string,
  args: Record<string, unknown>,
): Promise<{ isError: boolean; text: string; body: Body }> {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { isError: result.isError === true, text, body };
}

/** オブジェクトを並べた 1 ページの文書（xref は手で組む） */
function pdf(objects: Array<[number, string]>, trailer: string): Buffer {
  let body = '%PDF-1.7\n';
  const offsets = new Map<number, number>();
  for (const [n, s] of objects) {
    offsets.set(n, body.length);
    body += `${n} 0 obj\n${s}\nendobj\n`;
  }
  const max = Math.max(...objects.map(([n]) => n));
  const xref = body.length;
  body += `xref\n0 ${max + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= max; i++) {
    const at = offsets.get(i);
    body +=
      at === undefined ? '0000000000 65535 f \n' : `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n${trailer}\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const PAGES: Array<[number, string]> = [
  [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
  [3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>'],
];

const files = {
  rootMissing: '',
  rootNotDict: '',
  rootOk: '',
  unreadable: '',
  locked: '',
  threeHits: '',
  startxrefZero: '',
  startxrefZeroNoPages: '',
  cutEarly: '',
};
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'unreadable-inputs-'));
  const put = (name: string, bytes: Buffer) => {
    const p = join(dir, name);
    writeFileSync(p, bytes);
    return p;
  };
  // /Root が存在しないオブジェクトを指す
  files.rootMissing = put('root-missing.pdf', pdf(PAGES, '<< /Size 4 /Root 1 0 R >>'));
  // /Root が整数を指す（§7.7.2 の catalog は辞書）
  files.rootNotDict = put(
    'root-not-dict.pdf',
    pdf([[1, '42'], ...PAGES], '<< /Size 4 /Root 1 0 R >>'),
  );
  // 読める catalog。/MarkInfo も /AcroForm も無い
  files.rootOk = put(
    'root-ok.pdf',
    pdf([[1, '<< /Type /Catalog /Pages 2 0 R >>'], ...PAGES], '<< /Size 4 /Root 1 0 R >>'),
  );
  // 空でない利用者パスワードの文書（鍵を導けない）
  files.locked = put(
    HALVES_SPECIMENS.failOk.name,
    Buffer.from(HALVES_SPECIMENS.failOk.base64, 'base64'),
  );
  // 「needle」が 3 か所に現れる 1 ページの文書
  const content =
    'BT /F1 12 Tf 72 720 Td (needle one) Tj 0 -20 Td (needle two) Tj 0 -20 Td (needle three) Tj ET';
  files.threeHits = put(
    'three-hits.pdf',
    pdf(
      [
        [1, '<< /Type /Catalog /Pages 2 0 R >>'],
        [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
        [
          3,
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R ' +
            '/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>',
        ],
        [4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`],
      ],
      '<< /Size 5 /Root 1 0 R >>',
    ),
  );
  // 読み取り権限の無いファイル
  // 最後の startxref が 0（§7.5.5）で、カタログがオブジェクトストリームの中にある。
  // pdf.js は開けず（Invalid Root reference）、recover は相互参照ストリームを探して読める（#155）
  const zeroStartxref = (bytes: Uint8Array): Buffer => {
    const text = Buffer.from(bytes).toString('latin1');
    const at = text.lastIndexOf('startxref');
    return Buffer.from(text.slice(0, at) + text.slice(at).replace(/\d+/, '0'), 'latin1');
  };
  const onePage = await PDFDocument.create();
  onePage.addPage([612, 792]);
  onePage.setTitle('Cut contract');
  files.startxrefZero = put('startxref-zero.pdf', zeroStartxref(await onePage.save()));
  // 同じ壊れ方で、ページの木の子の 1 つが無いオブジェクトを指す（最後までたどれない）
  const lostKid = await PDFDocument.create();
  lostKid.addPage([612, 792]);
  lostKid.setTitle('Cut contract');
  lostKid.catalog.Pages().Kids().push(PDFRef.of(9999));
  files.startxrefZeroNoPages = put(
    'startxref-zero-no-pages.pdf',
    zeroStartxref(await lostKid.save()),
  );
  // 先頭 3 分の 1 だけ。カタログの辞書を含まない
  const whole = pdf(
    [
      [3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>'],
      [4, `<< /Title (${'x'.repeat(400)}) >>`],
      [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
      [1, '<< /Type /Catalog /Pages 2 0 R >>'],
    ],
    '<< /Size 5 /Root 1 0 R /Info 4 0 R >>',
  );
  files.cutEarly = put('cut-early.pdf', whole.subarray(0, Math.floor(whole.length / 3)));

  files.unreadable = join(dir, 'no-permission.pdf');
  writeFileSync(files.unreadable, Buffer.from('%PDF-1.7\n'));
  chmodSync(files.unreadable, 0o000);

  const server = new McpServer({ name: 'unreadable-inputs-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'unreadable-inputs-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  chmodSync(files.unreadable, 0o600);
  await client?.close();
});

describe('SPEC-READER-COMMON-ERRORS-008 入力を読めないファイルシステムのエラーは INVALID_ARGUMENT にする', () => {
  it.skipIf(isRoot)('SPEC-READER-COMMON-ERRORS-008 読み取り権限の無いファイル', async () => {
    const { isError, body } = await call('get_page_count', { filePath: files.unreadable });
    expect(isError).toBe(true);
    expect(body.code).toBe('INVALID_ARGUMENT');
    expect(body.retryable).toBe(true);
    expect(body.detail?.reason).toBe('PERMISSION_DENIED');
    expect(body.detail?.path).toBe(files.unreadable);
    expect(body.error).toContain(files.unreadable);
  });
});

/**
 * inspect_tags と extract_tables で同じことを確かめる。
 * 🔴 describe / it の名前は文字列のまま書く。spec-ids はテスト名から仕様 ID を読むので、
 * テンプレートで組み立てた名前の ID は数えられない（2026-11-06、archive の後の check で発覚）。
 */
const catalogCases = (tool: 'inspect_tags' | 'extract_tables') => ({
  rootMissing: async () => {
    const { isError, body } = await call(tool, {
      filePath: files.rootMissing,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(body.isTagged).toBeNull();
    expect(body.note).toMatch(/catalog/);
  },
  rootNotDict: async () => {
    const { body } = await call(tool, { filePath: files.rootNotDict, responseFormat: 'json' });
    expect(body.isTagged).toBeNull();
  },
  rootOk: async () => {
    const { body } = await call(tool, { filePath: files.rootOk, responseFormat: 'json' });
    expect(body.isTagged).toBe(false);
  },
});

describe('SPEC-READER-INSPECT-TAGS-002 catalog を読めない文書ではタグの有無を答えない', () => {
  const c = catalogCases('inspect_tags');
  it('SPEC-READER-INSPECT-TAGS-002 Root が指すオブジェクトが無い', c.rootMissing);
  it('SPEC-READER-INSPECT-TAGS-002 Root が辞書でないものを指す', c.rootNotDict);
  it('SPEC-READER-INSPECT-TAGS-002 読めた catalog に MarkInfo が無い', c.rootOk);
});

describe('SPEC-READER-EXTRACT-TABLES-002 catalog を読めない文書ではタグの有無を答えない', () => {
  const c = catalogCases('extract_tables');
  it('SPEC-READER-EXTRACT-TABLES-002 Root が指すオブジェクトが無い', c.rootMissing);
  it('SPEC-READER-EXTRACT-TABLES-002 Root が辞書でないものを指す', c.rootNotDict);
  it('SPEC-READER-EXTRACT-TABLES-002 読めた catalog に MarkInfo が無い', c.rootOk);
});

describe('SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 catalog を読めない文書では構造木の読み取りを失敗として申告する', () => {
  it('SPEC-READER-EXTRACT-STRUCTURED-TEXT-002 Root が指すオブジェクトが無い', async () => {
    const { isError, body } = await call('extract_structured_text', {
      filePath: files.rootMissing,
      responseFormat: 'json',
    });
    if (isError) {
      expect(body.code).toBe('INVALID_PDF');
    } else {
      expect(body.isTagged).toBeNull();
      expect(body.scope.textExtraction.status).toBe('failed');
    }
  });
});

describe('SPEC-READER-INSPECT-SIGNATURES-001 catalog を読めない文書では「AcroForm が無い」と答えない', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-001 Root が指すオブジェクトが無い', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.rootMissing,
      responseFormat: 'json',
    });
    expect(body.note).not.toMatch(/No AcroForm/);
    expect(body.note).toMatch(/catalog/);
    expect(body.note).toMatch(/not a document without signatures/);
  });

  it('SPEC-READER-INSPECT-SIGNATURES-001 読めた catalog に AcroForm が無い', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.rootOk,
      responseFormat: 'json',
    });
    expect(body.note).toBe('No AcroForm found in the document.');
  });
});

describe('SPEC-READER-INSPECT-SIGNATURES-007 署名フィールドを探せなかったときは、数を null にする', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-007 鍵を導けない文書の数は null', async () => {
    const { isError, body } = await call('inspect_signatures', {
      filePath: files.locked,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(body.totalFields).toBeNull();
    expect(body.signedCount).toBeNull();
    expect(body.unsignedCount).toBeNull();
    expect(body.fields).toBeNull();
    expect(body.note).toMatch(/not a document without signatures/);
  });

  it('SPEC-READER-INSPECT-SIGNATURES-007 catalog を読めない文書の数は null', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.rootMissing,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBeNull();
    expect(body.fields).toBeNull();
  });

  it('SPEC-READER-INSPECT-SIGNATURES-007 AcroForm の無い文書の数は 0', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.rootOk,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBe(0);
    expect(body.fields).toEqual([]);
  });
});

describe('SPEC-READER-RESPONSE-LIMIT-010 search_text は maxResults で切ったとき、JSON にも続きの取り方を書く', () => {
  it('SPEC-READER-RESPONSE-LIMIT-010 maxResults を超える件数が見つかった', async () => {
    const { body } = await call('search_text', {
      filePath: files.threeHits,
      query: 'needle',
      maxResults: 1,
      responseFormat: 'json',
    });
    expect(body.truncated).toBe(true);
    expect(body.totalMatches).toBe(3);
    expect(body.hint).toMatch(/pages/);
    expect(body.hint).toMatch(/maxResults/);
  });

  it('SPEC-READER-RESPONSE-LIMIT-010 切らなかったときは hint が無い', async () => {
    const { body } = await call('search_text', {
      filePath: files.threeHits,
      query: 'needle',
      maxResults: 20,
      responseFormat: 'json',
    });
    expect(body.truncated).toBe(false);
    expect(body.hint).toBeUndefined();
  });
});

describe('SPEC-READER-GET-PAGE-COUNT-003 pdf.js が開けないファイルは、ページの木をたどった数を返す', () => {
  it('SPEC-READER-GET-PAGE-COUNT-003 pdf.js が開けず、ページの木はたどれる', async () => {
    const { isError, body } = await call('get_page_count', {
      filePath: files.startxrefZero,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(body.pageCount).toBe(1);
    expect(body.scope.pageCountSource).toBe('page-tree');
    expect(body.scope.pagesReached).toBe(1);
  });

  it('SPEC-READER-GET-PAGE-COUNT-003 既定の応答は数値だけ', async () => {
    const { isError, text } = await call('get_page_count', { filePath: files.startxrefZero });
    expect(isError).toBe(false);
    expect(text).toBe('1');
  });

  it('SPEC-READER-GET-PAGE-COUNT-003 ページの木を最後までたどれないときは null', async () => {
    const { isError, body } = await call('get_page_count', {
      filePath: files.startxrefZeroNoPages,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(body.pageCount).toBeNull();
    expect(body.scope.pageCountSource).toBe('page-tree');
  });

  it('SPEC-READER-GET-PAGE-COUNT-003 pdf.js が開けるファイルは今までどおり', async () => {
    const { body } = await call('get_page_count', {
      filePath: files.rootOk,
      responseFormat: 'json',
    });
    expect(body.pageCount).toBe(1);
    expect(body.scope.pageCountSource).toBe('pdfjs');
  });

  it('SPEC-READER-GET-PAGE-COUNT-003 カタログを読めないファイルは INVALID_PDF', async () => {
    const { isError, body } = await call('get_page_count', {
      filePath: files.cutEarly,
      responseFormat: 'json',
    });
    expect(isError).toBe(true);
    expect(body.code).toBe('INVALID_PDF');
  });
});

describe('SPEC-READER-GET-METADATA-004 pdf.js が開けないファイルは、読めた項目を返し、読んでいない項目を null にする', () => {
  it('SPEC-READER-GET-METADATA-004 pdf.js が開けず、カタログと文書情報辞書は読める', async () => {
    const { isError, body } = await call('get_metadata', {
      filePath: files.startxrefZero,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(body.title).toBe('Cut contract');
    expect(body.pageCount).toBe(1);
    expect(body.pdfVersion).toBe('1.7');
    expect(body.hasSignatures).toBeNull();
    expect(body.isLinearized).toBeNull();
    expect(body.scope.documentOpen.status).toBe('failed');
    expect(body.scope.documentOpen.code).toBe('INVALID_PDF');
  });

  it('SPEC-READER-GET-METADATA-004 Markdown は、読んでいない項目を「いいえ」と書かない', async () => {
    const { isError, text } = await call('get_metadata', { filePath: files.startxrefZero });
    expect(isError).toBe(false);
    expect(text).toContain('Cut contract');
    expect(text).toContain('pdf.js could not open this file');
    expect(text).not.toMatch(/Has Signatures\W+(No|false)/);
    expect(text).not.toMatch(/Linearized\W+(No|false)/);
  });

  it('SPEC-READER-GET-METADATA-004 pdf.js が開けるファイルは今までどおり', async () => {
    const { body } = await call('get_metadata', {
      filePath: files.rootOk,
      responseFormat: 'json',
    });
    expect(typeof body.hasSignatures).toBe('boolean');
    expect(typeof body.isLinearized).toBe('boolean');
    expect(body.scope?.documentOpen).toBeUndefined();
  });

  it('SPEC-READER-GET-METADATA-004 カタログを読めないファイルは INVALID_PDF', async () => {
    const { isError, body } = await call('get_metadata', {
      filePath: files.cutEarly,
      responseFormat: 'json',
    });
    expect(isError).toBe(true);
    expect(body.code).toBe('INVALID_PDF');
  });
});
