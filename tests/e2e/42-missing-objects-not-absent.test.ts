/**
 * 42 - 途中で切れたファイルで、読めなかった数を 0 と言わない（pdf-agent-stack#79）
 *
 * openspec/specs の inspect-signatures 004・005、inspect-structure 010、inspect-fonts 001。
 * 0.43.0 までは、カタログとページの木までは読めて、その先で切れたファイルに
 * `totalFields: 0`・`totalPages: 0`・`totalFontCount: 0` を返していた。
 * `scope` や `note` を読まないホストには、署名もページもフォントも無い文書に見える。
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';

let client: Client;
const files = { full: '', cutAtPage: '', cutAfterSignature: '', unsigned: '' };

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

/**
 * 1 ページ・署名フィールド 1 つの PDF。オブジェクトの順はカタログ（1）・ページの木（2）・
 * ページ（3）・署名フィールド（4）・署名辞書（5）。`offsets` は各オブジェクトの先頭と、
 * 相互参照表の先頭（`xref`）のバイト位置。
 */
function signedSpecimen(withAcroForm = true): { bytes: Buffer; offsets: Record<string, number> } {
  const parts: string[] = [];
  const offsets: Record<string, number> = {};
  let length = 0;
  const push = (s: string) => {
    parts.push(s);
    length += Buffer.byteLength(s, 'latin1');
  };
  const object = (n: number, body: string) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${body}\nendobj\n`);
  };
  push('%PDF-1.7\n');
  object(
    1,
    withAcroForm
      ? '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] /SigFlags 3 >> >>'
      : '<< /Type /Catalog /Pages 2 0 R >>',
  );
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >> >>');
  object(4, '<< /FT /Sig /T (Signature1) /V 5 0 R >>');
  object(
    5,
    '<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /ETSI.CAdES.detached /ByteRange [0 0 0 0] /Contents <00> >>',
  );
  offsets.xref = length;
  push('xref\n0 6\n0000000000 65535 f \n');
  for (let n = 1; n <= 5; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${offsets.xref}\n%%EOF\n`);
  return { bytes: Buffer.from(parts.join(''), 'latin1'), offsets };
}

async function call(
  tool: string,
  args: Record<string, unknown>,
): Promise<{ text: string; body: Body }> {
  const result = (await client.callTool({ name: tool, arguments: args })) as {
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { text, body };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'missing-objects-'));
  const { bytes, offsets } = signedSpecimen();
  files.full = join(dir, 'full.pdf');
  writeFileSync(files.full, bytes);
  // ページの辞書の途中で切る: カタログとページの木は読め、3・4・5 番は無い
  files.cutAtPage = join(dir, 'cut-at-page.pdf');
  writeFileSync(files.cutAtPage, bytes.subarray(0, offsets[3] + 20));
  // 署名辞書の後、相互参照表の前で切る: オブジェクトはすべてあり、startxref が無い
  files.cutAfterSignature = join(dir, 'cut-after-signature.pdf');
  writeFileSync(files.cutAfterSignature, bytes.subarray(0, offsets.xref));
  files.unsigned = join(dir, 'unsigned.pdf');
  writeFileSync(files.unsigned, signedSpecimen(false).bytes);

  const server = new McpServer({ name: 'missing-objects-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'missing-objects-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('SPEC-READER-INSPECT-SIGNATURES-004 相互参照表が無く参照先が欠けた署名フィールドは、数を null にする', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-004 署名フィールドの前で切れたファイル', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.cutAtPage,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBeNull();
    expect(body.signedCount).toBeNull();
    expect(body.unsignedCount).toBeNull();
    expect(body.fields).toBeNull();
    expect(body.scope.signatureFields.status).toBe('failed');
    expect(body.scope.signatureFields.code).toBe('INVALID_PDF');
    expect(body.scope.signatureFields.missingObjects).toEqual([4]);
    expect(body.note).toContain('not a document without signatures');
  });

  it('SPEC-READER-INSPECT-SIGNATURES-004 markdown でも数を書かない', async () => {
    const { text } = await call('inspect_signatures', { filePath: files.cutAtPage });
    expect(text).not.toContain('No signature fields found');
    expect(text).toContain('not counted');
  });
});

describe('SPEC-READER-INSPECT-SIGNATURES-005 署名フィールドを探しきれたことを scope で返す', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-005 署名フィールドまで読めたファイル', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.cutAfterSignature,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBe(1);
    expect(body.scope.signatureFields.status).toBe('read');
  });

  it('SPEC-READER-INSPECT-SIGNATURES-005 壊れていない無署名の文書', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.unsigned,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBe(0);
    expect(body.scope.signatureFields.status).toBe('read');
  });

  it('SPEC-READER-INSPECT-SIGNATURES-005 壊れていない署名付きの文書', async () => {
    const { body } = await call('inspect_signatures', {
      filePath: files.full,
      responseFormat: 'json',
    });
    expect(body.totalFields).toBe(1);
    expect(body.scope.signatureFields.status).toBe('read');
  });
});

describe('SPEC-READER-INSPECT-STRUCTURE-010 ページの木を辿れなかったときは、総ページ数を null にする', () => {
  it('SPEC-READER-INSPECT-STRUCTURE-010 ページの辞書の途中で切れたファイル', async () => {
    const { body } = await call('inspect_structure', {
      filePath: files.cutAtPage,
      responseFormat: 'json',
    });
    expect(body.pageTree.totalPages).toBeNull();
    expect(body.note).toContain('page tree');
  });

  it('SPEC-READER-INSPECT-STRUCTURE-010 壊れていない 1 ページの文書', async () => {
    const { body } = await call('inspect_structure', {
      filePath: files.full,
      responseFormat: 'json',
    });
    expect(body.pageTree.totalPages).toBe(1);
  });
});

describe('SPEC-READER-INSPECT-FONTS-001 ページの木を辿れなかったときは、フォントの数を null にする', () => {
  it('SPEC-READER-INSPECT-FONTS-001 ページの辞書の途中で切れたファイル', async () => {
    const { body } = await call('inspect_fonts', {
      filePath: files.cutAtPage,
      responseFormat: 'json',
    });
    expect(body.fonts).toBeNull();
    expect(body.totalFontCount).toBeNull();
    expect(body.embeddedCount).toBeNull();
    expect(body.subsetCount).toBeNull();
    expect(body.pagesScanned).toBeNull();
    expect(body.note).toContain('page tree');
  });

  it('SPEC-READER-INSPECT-FONTS-001 markdown でも 0 と書かない', async () => {
    const { text } = await call('inspect_fonts', { filePath: files.cutAtPage });
    expect(text).not.toContain('No fonts found');
    expect(text).toContain('not counted');
  });

  it('SPEC-READER-INSPECT-FONTS-001 フォントの無い壊れていない文書', async () => {
    const { body } = await call('inspect_fonts', { filePath: files.full, responseFormat: 'json' });
    expect(body.totalFontCount).toBe(0);
    expect(body.pagesScanned).toBe(1);
  });
});
