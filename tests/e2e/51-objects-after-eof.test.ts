/**
 * 51 - 最後の %%EOF の後ろにバイトがあるファイルの結果に、そのことを書く（#151）
 *
 * openspec/specs の common-errors 020、inspect-signatures 006（変更 objects-after-eof）。
 * 増分更新（ISO 32000-2 §7.5.6）の途中で切れたファイルは、最後の `startxref` が前の版の
 * ものになり、前の版としてエラーなく読める。0.50.0 までは、署名フィールドを足した増分の
 * 途中で切れたファイルに `inspect_signatures` が `totalFields: 0`・`No AcroForm found` と答え、
 * 読んだのが前の版であることが応答のどこにも出なかった。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

let client: Client;
const files = {
  /** 1 つ目の版だけ。署名フィールドは無い */
  first: '',
  /** 署名フィールドを増分更新で足してある（完結している） */
  updated: '',
  /** 足した分の 2 つ目の `startxref` の手前で切れている */
  cut: '',
  /** 完結した 2 版の後ろに、次の増分の書きかけ（オブジェクト 2 個）がある */
  updatedThenCut: '',
  /** 1 つ目の版の後ろに `SomeData` */
  someData: '',
};

const entry = (offset: number) => `${String(offset).padStart(10, '0')} 00000 n \n`;

/** 1 ページの PDF（1 catalog、2 ページの木、3 ページ、4 フォント、5 内容）。 */
function firstRevision(): { body: string; xref: number } {
  const content = 'BT /F1 12 Tf 72 720 Td (Hello) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R ' +
      '/Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let body = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += entry(offset);
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { body, xref };
}

/** 署名フィールド（6 番、値は無い）を足す増分更新。catalog（1 番）を書き直す。 */
function withSignatureField(): string {
  const first = firstRevision();
  let body = first.body;
  const catalogAt = body.length;
  body += '1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R] >> >>\nendobj\n';
  const fieldAt = body.length;
  body +=
    '6 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature1) /Rect [0 0 0 0] ' +
    '/P 3 0 R >>\nendobj\n';
  const xref = body.length;
  body += `xref\n1 1\n${entry(catalogAt)}6 1\n${entry(fieldAt)}`;
  body += `trailer\n<< /Size 7 /Root 1 0 R /Prev ${first.xref} >>\nstartxref\n${xref}\n%%EOF\n`;
  return body;
}

async function callWith(
  name: string,
  args: Record<string, unknown>,
): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return { isError: result.isError === true, text };
}

async function call(
  name: string,
  filePath: string,
  extra: Record<string, unknown> = {},
): Promise<{ isError: boolean; body: Body }> {
  const { isError, text } = await callWith(name, { filePath, responseFormat: 'json', ...extra });
  return { isError, body: JSON.parse(text) };
}

/** SPEC-READER-COMMON-ERRORS-020 の 8 ツールと、必須の引数 */
const EIGHT: Array<[string, Record<string, unknown>]> = [
  ['inspect_structure', {}],
  ['inspect_catalog', {}],
  ['inspect_fonts', {}],
  ['locate_objects', { objectNumbers: [1] }],
  ['read_text', {}],
  ['search_text', { query: 'Hello' }],
  ['summarize', {}],
  ['inspect_signatures', {}],
];

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-after-eof-'));
  const first = firstRevision().body;
  const updated = withSignatureField();
  const put = (name: keyof typeof files, text: string) => {
    files[name] = join(dir, `${name}.pdf`);
    writeFileSync(files[name], Buffer.from(text, 'latin1'));
  };
  put('first', first);
  put('updated', updated);
  put('cut', updated.slice(0, updated.lastIndexOf('startxref')));
  put(
    'updatedThenCut',
    `${updated}1 0 obj\n<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R 7 0 R] >> >>\n` +
      'endobj\n7 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Sig /T (Signature2)',
  );
  put('someData', `${first}SomeData`);

  const server = new McpServer({ name: 'reader-after-eof', version: '0' });
  registerAllTools(server);
  client = new Client({ name: 'reader-after-eof-client', version: '0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
});

describe('SPEC-READER-COMMON-ERRORS-020 最後の %%EOF の後ろにバイトがあるファイルの結果には、そのことを書く', () => {
  for (const [name, extra] of EIGHT) {
    it(`SPEC-READER-COMMON-ERRORS-020 増分更新の途中で切れたファイルの結果: ${name}`, async () => {
      const { isError, body } = await call(name, files.cut, extra);
      expect(isError, JSON.stringify(body)).toBe(false);
      expect(body.scope.afterEof.objects).toBe(2);
      expect(body.scope.afterEof.bytes).toBeGreaterThan(0);
      expect(body.scope.afterEof.reason).toContain('%%EOF');
      expect(body.scope.afterEof.reason).toContain('incremental update');
      expect(body.scope.crossReference).toBeUndefined();
    });

    it(`SPEC-READER-COMMON-ERRORS-020 Markdown の応答にも書く: ${name}`, async () => {
      const { isError, text } = await callWith(name, {
        filePath: files.cut,
        responseFormat: 'markdown',
        ...extra,
      });
      expect(isError, text).toBe(false);
      expect(text.split('\n').some((line) => line.includes('After the last %%EOF'))).toBe(true);
    });

    it(`SPEC-READER-COMMON-ERRORS-020 壊れていないファイルでは書かない: ${name}`, async () => {
      for (const file of [files.first, files.updated]) {
        const { isError, body } = await call(name, file, extra);
        expect(isError, JSON.stringify(body)).toBe(false);
        expect(body.scope?.afterEof).toBeUndefined();
        const markdown = await callWith(name, {
          filePath: file,
          responseFormat: 'markdown',
          ...extra,
        });
        expect(markdown.text).not.toContain('%%EOF');
      }
    });
  }

  for (const name of ['inspect_structure', 'read_text']) {
    it(`SPEC-READER-COMMON-ERRORS-020 返す内容は前の版のまま: ${name}`, async () => {
      const cut = await call(name, files.cut);
      const first = await call(name, files.first);
      const { afterEof, ...restOfScope } = cut.body.scope;
      expect(afterEof.objects).toBe(2);
      const withoutAfterEof = { ...cut.body, scope: restOfScope };
      if (Object.keys(restOfScope).length === 0) delete withoutAfterEof.scope;
      expect(withoutAfterEof).toEqual(first.body);
    });
  }

  it('SPEC-READER-COMMON-ERRORS-020 オブジェクトでないバイトが後ろにあるファイル', async () => {
    const { body } = await call('inspect_structure', files.someData);
    expect(body.scope.afterEof.bytes).toBe(8);
    expect(body.scope.afterEof.objects).toBe(0);
    expect(body.scope.afterEof.reason).not.toContain('incremental update');
  });
});

describe('SPEC-READER-INSPECT-SIGNATURES-006 最後の %%EOF の後ろにオブジェクトがあるときは、前の版を読んだことを note に書く', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-006 署名を足した増分の途中で切れたファイル', async () => {
    const { body } = await call('inspect_signatures', files.cut);
    expect(body.totalFields).toBe(0);
    expect(body.scope.signatureFields.status).toBe('read');
    expect(body.scope.afterEof.objects).toBeGreaterThanOrEqual(1);
    expect(body.note).toContain('%%EOF');
    expect(body.note).toContain('not counted');
    expect(body.note).not.toBe('No AcroForm found in the document.');
  });

  it('SPEC-READER-INSPECT-SIGNATURES-006 2 つ目の署名を足した増分の途中で切れたファイル', async () => {
    const { body } = await call('inspect_signatures', files.updatedThenCut);
    expect(body.totalFields).toBe(1);
    expect(body.note).toContain('%%EOF');
    expect(body.note).toContain('not counted');
    // 対: 完結している同じ文書の数と同じ
    const whole = await call('inspect_signatures', files.updated);
    expect(whole.body.totalFields).toBe(1);
    expect(whole.body.note ?? '').not.toContain('%%EOF');
  });

  it('SPEC-READER-INSPECT-SIGNATURES-006 壊れていない無署名の文書は今までどおり', async () => {
    const { body } = await call('inspect_signatures', files.first);
    expect(body.note).toBe('No AcroForm found in the document.');
    expect(body.scope.afterEof).toBeUndefined();
  });
});
