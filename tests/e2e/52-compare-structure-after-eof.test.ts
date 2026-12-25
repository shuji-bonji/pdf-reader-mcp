/**
 * 52 - compare_structure は、最後の %%EOF の後ろにバイトがあるファイルを、ファイルごとに書く
 *
 * openspec/specs の common-errors 021（変更 compare-structure-after-eof）。
 * 0.51.0 までは、署名フィールドを足した文書と、同じ文書を足した分の途中で切ったファイルを
 * 比べると `Has Signatures: true / false` だけが返り、片方が前の版として読まれたことが
 * 応答のどこにも出なかった。020 の 8 ツールは `scope.afterEof` を返すが、`compare_structure` は
 * その 8 つに入っていない。ファイルが 2 つあるので、`scope.file1`・`scope.file2` の下に書く。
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

async function compare(
  filePath1: string,
  filePath2: string,
  responseFormat: 'json' | 'markdown' = 'json',
): Promise<{ isError: boolean; text: string; body: Body }> {
  const { isError, text } = await callWith('compare_structure', {
    filePath1,
    filePath2,
    responseFormat,
  });
  return { isError, text, body: responseFormat === 'json' ? JSON.parse(text) : undefined };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-compare-after-eof-'));
  const first = firstRevision().body;
  const updated = withSignatureField();
  const put = (name: keyof typeof files, text: string) => {
    files[name] = join(dir, `${name}.pdf`);
    writeFileSync(files[name], Buffer.from(text, 'latin1'));
  };
  put('first', first);
  put('updated', updated);
  put('cut', updated.slice(0, updated.lastIndexOf('startxref')));
  put('someData', `${first}SomeData`);

  const server = new McpServer({ name: 'reader-compare-after-eof', version: '0' });
  registerAllTools(server);
  client = new Client({ name: 'reader-compare-after-eof-client', version: '0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
});

describe('SPEC-READER-COMMON-ERRORS-021 compare_structure は、最後の %%EOF の後ろにバイトがあるファイルを、ファイルごとに書く', () => {
  it('SPEC-READER-COMMON-ERRORS-021 片方が増分更新の途中で切れたファイル', async () => {
    const { isError, body } = await compare(files.updated, files.cut);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.scope.file2.afterEof.objects).toBeGreaterThanOrEqual(1);
    expect(body.scope.file2.afterEof.reason).toContain('%%EOF');
    expect(body.scope.file2.afterEof.reason).toContain('incremental update');
    expect(body.scope.file1).toBeUndefined();
    // 3 つの値は、020 が同じファイルに書く値と同じ
    const single = await callWith('inspect_structure', {
      filePath: files.cut,
      responseFormat: 'json',
    });
    expect(body.scope.file2.afterEof).toEqual(JSON.parse(single.text).scope.afterEof);
  });

  it('SPEC-READER-COMMON-ERRORS-021 片方が増分更新の途中で切れたファイル: 引数の順を入れ替える', async () => {
    const { body } = await compare(files.cut, files.updated);
    expect(body.scope.file1.afterEof.objects).toBeGreaterThanOrEqual(1);
    expect(body.scope.file2).toBeUndefined();
  });

  it('SPEC-READER-COMMON-ERRORS-021 片方が増分更新の途中で切れたファイル: オブジェクトでないバイト', async () => {
    const { body } = await compare(files.first, files.someData);
    expect(body.scope.file2.afterEof.bytes).toBe(8);
    expect(body.scope.file2.afterEof.objects).toBe(0);
    expect(body.scope.file2.afterEof.reason).not.toContain('incremental update');
  });

  it('SPEC-READER-COMMON-ERRORS-021 Markdown の応答にも書く', async () => {
    const { isError, text } = await compare(files.updated, files.cut, 'markdown');
    expect(isError).toBe(false);
    const lines = text.split('\n').filter((line) => line.includes('%%EOF'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('cut.pdf');
    expect(lines[0]).not.toContain('updated.pdf');
  });

  it('SPEC-READER-COMMON-ERRORS-021 比べた値は変えない', async () => {
    const withCut = await compare(files.updated, files.cut);
    const withFirst = await compare(files.updated, files.first);
    const strip = (body: Body) => {
      const { scope: _scope, file2: _file2, ...rest } = body;
      return {
        ...rest,
        diffs: rest.diffs.filter((d: { property: string }) => d.property !== 'File Size'),
      };
    };
    expect(withFirst.body.scope).toBeUndefined();
    expect(strip(withCut.body)).toEqual(strip(withFirst.body));
  });

  it('SPEC-READER-COMMON-ERRORS-021 どちらも当たらない', async () => {
    const { body, text } = await compare(files.first, files.updated);
    expect(body.scope).toBeUndefined();
    const markdown = await compare(files.first, files.updated, 'markdown');
    expect(markdown.text).not.toContain('%%EOF');
    // 鍵の並びも今までどおり（scope の鍵そのものが無い）
    expect(Object.keys(JSON.parse(text))).toEqual([
      'file1',
      'file2',
      'diffs',
      'fontComparison',
      'summary',
    ]);
  });
});
