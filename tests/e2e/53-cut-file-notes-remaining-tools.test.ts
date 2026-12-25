/**
 * 53 - 切れたファイルを読んだことの記載を、残りのツールに広げる
 *
 * openspec/specs の common-errors 022〜025 と inspect-struct-parents 009
 * （変更 cut-file-notes-remaining-tools、#148 の残り）。
 *
 * 0.52.0 までは、`scope.crossReference`（相互参照表を作り直して読んだ）を 7 ツール、
 * `scope.afterEof`（最後の %%EOF の後ろにバイトがある）を 8 ツールと `compare_structure` だけが
 * 返していた。同じファイルを渡しても、ツールによって、切れたことが応答に出たり出なかったりした。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rendererAvailable } from '../../src/services/page-renderer.js';
import { registerAllTools } from '../../src/tools/index.js';

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

const available = await rendererAvailable();

let client: Client;
const files = {
  /** 1 つ目の版だけ。壊れていない */
  first: '',
  /** `first` の相互参照表の先頭の `xref` を `xxxx` に書き換えた。オブジェクトはそろっている */
  brokenTable: '',
  /** `first` を相互参照表の手前で切った。`startxref` が無い */
  cutNoStartxref: '',
  /** 署名フィールドを増分更新で足してある（完結している） */
  updated: '',
  /** 足した分の 2 つ目の `startxref` の手前で切れている */
  cutInUpdate: '',
  /** catalog が `/Metadata 6 0 R` を持つ文書を、6 番より前で切った */
  metadataMissing: '',
  /** 同じ文書を、6 番より後ろで切った */
  metadataPresent: '',
  /** catalog が `/StructTreeRoot 6 0 R` を持つ文書を、6 番より前で切った */
  structRootMissing: '',
};

const entry = (offset: number) => `${String(offset).padStart(10, '0')} 00000 n \n`;

const CONTENT = 'BT /F1 12 Tf 72 720 Td (Hello) Tj ET';

/**
 * 1 ページの PDF（1 catalog、2 ページの木、3 ページ、4 フォント、5 内容、あれば 6 番）。
 * `sixAt` は 6 番のオブジェクトの始まる位置（6 番が無ければ相互参照表の位置）。
 */
function document(
  catalogExtra = '',
  six?: string,
): { body: string; xref: number; sixAt: number; afterSix: number } {
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R${catalogExtra} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R ' +
      '/Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${CONTENT.length} >>\nstream\n${CONTENT}\nendstream`,
    ...(six === undefined ? [] : [six]),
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
  return { body, xref, sixAt: offsets[5] ?? xref, afterSix: xref };
}

/** 署名フィールド（6 番、値は無い）を足す増分更新。catalog（1 番）を書き直す。 */
function withSignatureField(): string {
  const first = document();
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

const XMP =
  '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
  '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></rdf:RDF></x:xmpmeta>' +
  '<?xpacket end="w"?>';

/** ツールごとの、`filePath` のほかの引数 */
const EXTRA: Record<string, Record<string, unknown>> = { render_page: { pages: '1' } };

/** JSON を返す 9 ツール（022）。`inspect_signatures` を除いた 8 つが 023 の対象 */
const JSON_TOOLS = [
  'get_page_count',
  'get_metadata',
  'inspect_annotations',
  'inspect_tags',
  'inspect_struct_parents',
  'inspect_form',
  'inspect_signatures',
  'extract_tables',
  'extract_structured_text',
];
/** JSON を返さない 2 ツール。`render_page` は描画の部品があるときだけ試す */
const TEXT_ONLY_TOOLS = ['read_images', ...(available ? ['render_page'] : [])];
/** Markdown または既定の形で行を書くツール（`get_page_count` は数値だけなので入らない） */
const MARKDOWN_TOOLS = [...JSON_TOOLS.filter((t) => t !== 'get_page_count'), ...TEXT_ONLY_TOOLS];

const REBUILT_LINE = 'Cross-reference table: rebuilt';

async function call(
  name: string,
  filePath: string,
  responseFormat?: 'json' | 'markdown',
): Promise<{ isError: boolean; text: string }> {
  const args: Record<string, unknown> = { filePath, ...(EXTRA[name] ?? {}) };
  if (responseFormat && !TEXT_ONLY_TOOLS.includes(name) && name !== 'render_page') {
    args.responseFormat = responseFormat;
  }
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return { isError: result.isError === true, text };
}

async function json(name: string, filePath: string): Promise<{ isError: boolean; body: Body }> {
  const { isError, text } = await call(name, filePath, 'json');
  return { isError, body: JSON.parse(text) };
}

async function compare(
  filePath1: string,
  filePath2: string,
  responseFormat: 'json' | 'markdown' = 'json',
): Promise<{ isError: boolean; text: string; body: Body }> {
  const result = (await client.callTool({
    name: 'compare_structure',
    arguments: { filePath1, filePath2, responseFormat },
  })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return {
    isError: result.isError === true,
    text,
    body: responseFormat === 'json' ? JSON.parse(text) : undefined,
  };
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'reader-cut-file-notes-'));
  const put = (name: keyof typeof files, text: string) => {
    files[name] = join(dir, `${name}.pdf`);
    writeFileSync(files[name], Buffer.from(text, 'latin1'));
  };
  const first = document();
  put('first', first.body);
  put(
    'brokenTable',
    `${first.body.slice(0, first.xref)}xxxx${first.body.slice(first.xref + 'xref'.length)}`,
  );
  put('cutNoStartxref', first.body.slice(0, first.xref));
  const updated = withSignatureField();
  put('updated', updated);
  put('cutInUpdate', updated.slice(0, updated.lastIndexOf('startxref')));

  const withMetadata = document(
    ' /Metadata 6 0 R',
    `<< /Type /Metadata /Subtype /XML /Length ${XMP.length} >>\nstream\n${XMP}\nendstream`,
  );
  put('metadataMissing', withMetadata.body.slice(0, withMetadata.sixAt));
  put('metadataPresent', withMetadata.body.slice(0, withMetadata.afterSix));

  const tagged = document(
    ' /StructTreeRoot 6 0 R /MarkInfo << /Marked true >>',
    '<< /Type /StructTreeRoot >>',
  );
  put('structRootMissing', tagged.body.slice(0, tagged.sixAt));

  const server = new McpServer({ name: 'reader-cut-file-notes', version: '0' });
  registerAllTools(server);
  client = new Client({ name: 'reader-cut-file-notes-client', version: '0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
});

describe('SPEC-READER-COMMON-ERRORS-022 残りの 11 ツールも、作り直した相互参照表で読んだことを書く', () => {
  for (const tool of JSON_TOOLS) {
    it(`SPEC-READER-COMMON-ERRORS-022 相互参照表だけが壊れたファイルの JSON: ${tool}`, async () => {
      const { isError, body } = await json(tool, files.brokenTable);
      expect(isError, JSON.stringify(body)).toBe(false);
      expect(body.scope.crossReference.status).toBe('rebuilt');
      expect(body.scope.crossReference.reason).toEqual(expect.any(String));
      expect(body.scope.crossReference.reason.length).toBeGreaterThan(0);
      // 値は 018 が同じファイルに書くものと同じ
      const reference = await json('inspect_structure', files.brokenTable);
      expect(body.scope.crossReference).toEqual(reference.body.scope.crossReference);
    });
  }

  for (const tool of MARKDOWN_TOOLS) {
    it(`SPEC-READER-COMMON-ERRORS-022 Markdown と文字の部分にも書く: ${tool}`, async () => {
      const { isError, text } = await call(tool, files.brokenTable, 'markdown');
      expect(isError, text).toBe(false);
      expect(text.split('\n').filter((line) => line.includes(REBUILT_LINE))).toHaveLength(1);
    });
  }

  it('SPEC-READER-COMMON-ERRORS-022 get_page_count の数値だけの応答は変えない', async () => {
    expect((await call('get_page_count', files.brokenTable)).text).toBe('1');
    expect((await call('get_page_count', files.brokenTable, 'markdown')).text).toBe('1');
  });

  for (const tool of ['inspect_form', 'inspect_signatures', 'inspect_tags']) {
    it(`SPEC-READER-COMMON-ERRORS-022 途中で切れたファイルの結果: ${tool}`, async () => {
      const { isError, body } = await json(tool, files.cutNoStartxref);
      expect(isError, JSON.stringify(body)).toBe(false);
      expect(body.scope.crossReference.status).toBe('rebuilt');
    });
  }

  for (const tool of [...JSON_TOOLS, ...TEXT_ONLY_TOOLS]) {
    it(`SPEC-READER-COMMON-ERRORS-022 壊れていないファイルでは書かない: ${tool}`, async () => {
      const markdown = await call(tool, files.first, 'markdown');
      expect(markdown.isError, markdown.text).toBe(false);
      expect(markdown.text).not.toContain(REBUILT_LINE);
      if (TEXT_ONLY_TOOLS.includes(tool)) return;
      const { body } = await json(tool, files.first);
      expect(body.scope?.crossReference).toBeUndefined();
    });
  }

  it('SPEC-READER-COMMON-ERRORS-022 相互参照表だけが壊れたファイルの JSON: 返す数と内容は変えない', async () => {
    for (const tool of JSON_TOOLS) {
      const broken = (await json(tool, files.brokenTable)).body;
      const whole = (await json(tool, files.first)).body;
      const { crossReference: _crossReference, ...scope } = broken.scope;
      const rest = { ...broken, scope: Object.keys(scope).length > 0 ? scope : undefined };
      // ファイルの中身は 4 バイトだけ違う。大きさは同じ
      expect(rest, tool).toEqual({ ...whole, scope: whole.scope });
    }
  });
});

describe('SPEC-READER-COMMON-ERRORS-023 残りの 10 ツールも、最後の %%EOF の後ろにバイトがあることを書く', () => {
  const jsonTools = JSON_TOOLS.filter((t) => t !== 'inspect_signatures');
  const markdownTools = MARKDOWN_TOOLS.filter((t) => t !== 'inspect_signatures');

  for (const tool of jsonTools) {
    it(`SPEC-READER-COMMON-ERRORS-023 増分更新の途中で切れたファイルの JSON: ${tool}`, async () => {
      const { isError, body } = await json(tool, files.cutInUpdate);
      expect(isError, JSON.stringify(body)).toBe(false);
      expect(body.scope.afterEof.objects).toBeGreaterThanOrEqual(1);
      expect(body.scope.afterEof.reason).toContain('%%EOF');
      expect(body.scope.afterEof.reason).toContain('incremental update');
      expect(body.scope.crossReference).toBeUndefined();
      // 値は 020 が同じファイルに書くものと同じ
      const reference = await json('inspect_structure', files.cutInUpdate);
      expect(body.scope.afterEof).toEqual(reference.body.scope.afterEof);
    });
  }

  for (const tool of markdownTools) {
    it(`SPEC-READER-COMMON-ERRORS-023 Markdown と文字の部分にも書く: ${tool}`, async () => {
      const { isError, text } = await call(tool, files.cutInUpdate, 'markdown');
      expect(isError, text).toBe(false);
      expect(text.split('\n').filter((line) => line.includes('%%EOF'))).toHaveLength(1);
    });
  }

  it('SPEC-READER-COMMON-ERRORS-023 Markdown と文字の部分にも書く: get_page_count は数値だけ', async () => {
    expect((await call('get_page_count', files.cutInUpdate)).text).toBe('1');
  });

  for (const tool of ['inspect_tags', 'inspect_form']) {
    it(`SPEC-READER-COMMON-ERRORS-023 返す内容は前の版のまま: ${tool}`, async () => {
      const cut = (await json(tool, files.cutInUpdate)).body;
      const first = (await json(tool, files.first)).body;
      const { afterEof: _afterEof, ...scope } = cut.scope;
      expect({ ...cut, scope }).toEqual(first);
    });
  }

  for (const tool of [...jsonTools, ...TEXT_ONLY_TOOLS]) {
    it(`SPEC-READER-COMMON-ERRORS-023 壊れていないファイルでは書かない: ${tool}`, async () => {
      for (const file of [files.first, files.updated]) {
        const markdown = await call(tool, file, 'markdown');
        expect(markdown.isError, markdown.text).toBe(false);
        expect(markdown.text).not.toContain('%%EOF');
        if (TEXT_ONLY_TOOLS.includes(tool)) continue;
        const { body } = await json(tool, file);
        expect(body.scope?.afterEof).toBeUndefined();
      }
    });
  }
});

describe('SPEC-READER-COMMON-ERRORS-024 compare_structure は、作り直した相互参照表で読んだファイルを、ファイルごとに書く', () => {
  it('SPEC-READER-COMMON-ERRORS-024 片方の相互参照表が壊れたファイル', async () => {
    const { isError, body } = await compare(files.first, files.brokenTable);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.scope.file2.crossReference.status).toBe('rebuilt');
    expect(body.scope.file1).toBeUndefined();
    const reference = await json('inspect_structure', files.brokenTable);
    expect(body.scope.file2.crossReference).toEqual(reference.body.scope.crossReference);
  });

  it('SPEC-READER-COMMON-ERRORS-024 片方の相互参照表が壊れたファイル: 引数の順を入れ替える', async () => {
    const { body } = await compare(files.brokenTable, files.first);
    expect(body.scope.file1.crossReference.status).toBe('rebuilt');
    expect(body.scope.file2).toBeUndefined();
  });

  it('SPEC-READER-COMMON-ERRORS-024 片方の相互参照表が壊れたファイル: 比べた値は変えない', async () => {
    const broken = (await compare(files.first, files.brokenTable)).body;
    const whole = (await compare(files.first, files.first)).body;
    const { scope: _scope, file2: _file2, ...rest } = broken;
    const { file2: _whole2, ...expected } = whole;
    expect(rest).toEqual(expected);
  });

  it('SPEC-READER-COMMON-ERRORS-024 片方の相互参照表が壊れたファイル: afterEof と並べて書く', async () => {
    const { body } = await compare(files.brokenTable, files.cutInUpdate);
    expect(Object.keys(body.scope.file1)).toEqual(['crossReference']);
    expect(Object.keys(body.scope.file2)).toEqual(['afterEof']);
  });

  it('SPEC-READER-COMMON-ERRORS-024 Markdown の応答にも書く', async () => {
    const { isError, text } = await compare(files.first, files.brokenTable, 'markdown');
    expect(isError).toBe(false);
    const lines = text.split('\n').filter((line) => line.includes('rebuilt'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('brokenTable.pdf');
    expect(lines[0]).not.toContain('first.pdf');
  });

  it('SPEC-READER-COMMON-ERRORS-024 どちらも当たらない', async () => {
    const { body, text } = await compare(files.first, files.updated);
    expect(body.scope).toBeUndefined();
    expect(Object.keys(JSON.parse(text))).toEqual([
      'file1',
      'file2',
      'diffs',
      'fontComparison',
      'summary',
    ]);
    const markdown = await compare(files.first, files.updated, 'markdown');
    expect(markdown.text).not.toContain('rebuilt');
  });
});

describe('SPEC-READER-COMMON-ERRORS-025 summarize は、Metadata の参照先がファイルに無いことを INTERNAL_ERROR で返さない', () => {
  it('SPEC-READER-COMMON-ERRORS-025 Metadata のストリームより前で切れたファイル', async () => {
    const { isError, body } = await json('summarize', files.metadataMissing);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.scope.xmpDeclarations.status).toBe('failed');
    expect(body.scope.xmpDeclarations.code).toBe('INVALID_PDF');
    expect(body.scope.xmpDeclarations.missingObjects).toEqual([6]);
    expect(body.scope.xmpDeclarations.reason).not.toContain('null');
    expect(body.declaredConformance).toBeNull();
  });

  it('SPEC-READER-COMMON-ERRORS-025 Metadata のストリームより後ろで切れたファイル', async () => {
    const { isError, body } = await json('summarize', files.metadataPresent);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.scope.xmpDeclarations.status).toBe('read');
  });
});

describe('SPEC-READER-INSPECT-STRUCT-PARENTS-009 構造木の根がファイルに無いときは、無いと答えない', () => {
  it('SPEC-READER-INSPECT-STRUCT-PARENTS-009 構造木の根より前で切れたタグ付き PDF', async () => {
    const { isError, body } = await json('inspect_struct_parents', files.structRootMissing);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.structTreeRoot).toBeNull();
    expect(body.scope.structParents.status).toBe('failed');
    expect(body.scope.structParents.code).toBe('INVALID_PDF');
    expect(body.scope.structParents.missingObjects).toContain(6);
    expect(body.note).not.toContain('no /StructTreeRoot');
    expect(body.parentTree.entries).toBeNull();
    expect(body.holders.pages.withStructParents).toBeNull();
    expect(body.keysHeldByMoreThanOneObject).toBeNull();
  });

  it('SPEC-READER-INSPECT-STRUCT-PARENTS-009 StructTreeRoot のキーが無い、切れたファイル', async () => {
    const { isError, body } = await json('inspect_struct_parents', files.cutNoStartxref);
    expect(isError, JSON.stringify(body)).toBe(false);
    expect(body.structTreeRoot).toBe(false);
    expect(body.scope.structParents.status).toBe('read');
  });
});
