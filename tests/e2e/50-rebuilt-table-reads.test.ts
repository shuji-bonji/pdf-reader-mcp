/**
 * 50 - 作り直した相互参照表で読んだことを、応答に書く（#148 の残り）
 *
 * openspec/specs の common-errors 018・019、inspect-fonts 002、inspect-catalog 005
 * （変更 rebuilt-table-reads）。途中で切れたファイル（`startxref` が無い）は、相互参照表を
 * 作り直して読む。0.49.0 までは、`inspect_fonts` がフォント辞書の無いフォントを数えずに飛ばし、
 * `inspect_catalog` が参照先の無い `/Outlines` を「null と書かれている」と答え、`locate_objects` が
 * 切れた位置より後ろの番号を「後の版で解放された」と答えていた。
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
const files = { whole: '', beforeFont2: '', beforeLeaf: '', afterAll: '' };

/**
 * 1 ページの PDF。オブジェクトは番号の順に並ぶ:
 * 1 catalog、2 ページの木、3 ページ、4・5 フォント、6 内容、7 しおりの根、8 しおりの項目、
 * 9 名前付きの行き先の木の根、10 その葉。
 */
function specimen(): Buffer {
  const content = 'BT /F1 12 Tf 72 720 Td (Hello) Tj /F2 12 Tf (World) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 7 0 R /Names << /Dests 9 0 R >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R ' +
      '/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Outlines /First 8 0 R /Last 8 0 R /Count 1 >>',
    '<< /Title (Top) /Parent 7 0 R /Dest [3 0 R /Fit] >>',
    '<< /Kids [10 0 R] >>',
    '<< /Limits [(d1) (d1)] /Names [(d1) [3 0 R /Fit]] >>',
  ];
  let body = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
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

/** SPEC-READER-COMMON-ERRORS-018 の 7 ツールと、必須の引数 */
const SEVEN: Array<[string, Record<string, unknown>]> = [
  ['inspect_structure', {}],
  ['inspect_catalog', {}],
  ['inspect_fonts', {}],
  ['locate_objects', { objectNumbers: [1] }],
  ['read_text', {}],
  ['search_text', { query: 'Hello' }],
  ['summarize', {}],
];

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-rebuilt-'));
  const whole = specimen();
  const text = whole.toString('latin1');
  const at = (needle: string) => {
    const i = text.indexOf(needle);
    expect(i).toBeGreaterThan(0);
    return i;
  };
  files.whole = join(dir, 'whole.pdf');
  files.beforeFont2 = join(dir, 'before-font2.pdf');
  files.beforeLeaf = join(dir, 'before-leaf.pdf');
  files.afterAll = join(dir, 'after-all.pdf');
  writeFileSync(files.whole, whole);
  // 1 つ目のフォント（4 番）まである。2 つ目のフォント（5 番）から後ろが無い
  writeFileSync(files.beforeFont2, whole.subarray(0, at('\n5 0 obj') + 1));
  // しおりまである。名前付きの行き先の木の葉（10 番）が無い
  writeFileSync(files.beforeLeaf, whole.subarray(0, at('\n10 0 obj') + 1));
  // オブジェクトは全部あるが、相互参照表・trailer・startxref が無い
  writeFileSync(files.afterAll, whole.subarray(0, at('\nxref') + 1));

  const server = new McpServer({ name: 'reader-rebuilt', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'reader-rebuilt', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('50 - rebuilt table reads', () => {
  for (const [name, extra] of SEVEN) {
    it(`SPEC-READER-COMMON-ERRORS-018 ${name} は、途中で切れたファイルの結果に scope.crossReference を書く`, async () => {
      const { isError, body } = await call(name, files.afterAll, extra);
      expect(isError).toBe(false);
      expect(body.scope.crossReference.status).toBe('rebuilt');
      expect(typeof body.scope.crossReference.reason).toBe('string');
      expect(body.scope.crossReference.reason.length).toBeGreaterThan(0);
    });
  }

  for (const [name, extra] of SEVEN) {
    it(`SPEC-READER-COMMON-ERRORS-018 ${name} は、切っていないファイルに scope.crossReference を書かない`, async () => {
      const { isError, body } = await call(name, files.whole, extra);
      expect(isError).toBe(false);
      expect(body.scope?.crossReference).toBeUndefined();
    });
  }

  for (const [name, extra] of SEVEN) {
    it(`SPEC-READER-COMMON-ERRORS-018 ${name} の Markdown は、作り直して読んだことを 1 行書く`, async () => {
      const line = 'Cross-reference table: rebuilt';
      const cut = await callWith(name, { filePath: files.afterAll, ...extra });
      expect(cut.isError).toBe(false);
      expect(cut.text.split('\n').filter((l) => l.includes(line))).toHaveLength(1);
      const whole = await callWith(name, { filePath: files.whole, ...extra });
      expect(whole.text).not.toContain(line);
    });
  }

  it('SPEC-READER-COMMON-ERRORS-019 切れた位置より後ろにあった番号を「解放された」と書かない', async () => {
    const { isError, body } = await call('locate_objects', files.beforeLeaf, {
      objectNumbers: [9, 10],
    });
    expect(isError).toBe(false);
    const [nine, ten] = body.objects;
    expect(nine.found).toBe(true);
    expect(ten.found).toBe(false);
    expect(ten.reason).not.toContain('freed');
    expect(ten.reason).toContain('cut short');
  });

  it('SPEC-READER-COMMON-ERRORS-019 切っていないファイルに無い番号の理由は変えない', async () => {
    const { body } = await call('locate_objects', files.whole, { objectNumbers: [99] });
    expect(body.objects[0].found).toBe(false);
    expect(body.objects[0].reason).toBe(
      'No object with this number exists in the document as parsed. An object freed by a ' +
        'later revision is expected to look like this.',
    );
  });

  it('SPEC-READER-INSPECT-FONTS-002 フォント辞書より前で切れた文書は、一覧と数を返さない', async () => {
    const { isError, body } = await call('inspect_fonts', files.beforeFont2);
    expect(isError).toBe(false);
    expect(body.fonts).toBeNull();
    expect(body.totalFontCount).toBeNull();
    expect(body.embeddedCount).toBeNull();
    expect(body.subsetCount).toBeNull();
    expect(body.scope.fonts.status).toBe('failed');
    expect(body.scope.fonts.code).toBe('INVALID_PDF');
    expect(body.scope.fonts.missingObjects).toEqual([5]);
    expect(body.note).toContain('not a document without fonts');
  });

  it('SPEC-READER-INSPECT-FONTS-002 フォントがすべてファイルにある切れた文書は、切る前と同じ数を返す', async () => {
    const whole = await call('inspect_fonts', files.whole);
    expect(whole.body.totalFontCount).toBe(2);
    for (const file of [files.beforeLeaf, files.afterAll]) {
      const { body } = await call('inspect_fonts', file);
      expect(body.totalFontCount).toBe(2);
      expect(body.fonts).toEqual(whole.body.fonts);
      expect(body.scope.fonts).toBeUndefined();
    }
  });

  it('SPEC-READER-INSPECT-CATALOG-005 しおりの根より前で切れた文書は、/Outlines を読めなかったと書く', async () => {
    const { isError, body } = await call('inspect_catalog', files.beforeFont2);
    expect(isError).toBe(false);
    expect(body.outlines.status).toBe('unreadable');
    expect(body.outlines.missingObjects).toEqual([7]);
    expect(body.outlines.reason).not.toContain('is null');
  });

  it('SPEC-READER-INSPECT-CATALOG-005 名前の木の参照先が無いときは、行き先の数を 0 と答えない', async () => {
    // 木の根（9 番）が無い
    const noRoot = await call('inspect_catalog', files.beforeFont2);
    expect(noRoot.body.names.dests).toBeNull();
    // 根はあるが、葉（10 番）が無い
    const noLeaf = await call('inspect_catalog', files.beforeLeaf);
    expect(noLeaf.body.names.dests).toBeNull();
    // /JavaScript は catalog の /Names に鍵が無い。これは読めたうえでの 0
    expect(noLeaf.body.names.javaScript).toBe(0);
  });

  it('SPEC-READER-INSPECT-CATALOG-005 項目がすべてファイルにある切れた文書は、切る前と同じ値を返す', async () => {
    const whole = await call('inspect_catalog', files.whole);
    expect(whole.body.outlines.count).toBe(1);
    expect(whole.body.names.dests).toBe(1);
    const { body } = await call('inspect_catalog', files.afterAll);
    expect(body.outlines).toEqual(whole.body.outlines);
    expect(body.names).toEqual(whole.body.names);
    // しおりはあるが、名前の木の葉だけが無い文書でも、しおりは読める
    const noLeaf = await call('inspect_catalog', files.beforeLeaf);
    expect(noLeaf.body.outlines.count).toBe(1);
  });
});
