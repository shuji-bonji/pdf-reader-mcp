/**
 * 43 - inspect_form: フォームのフィールドの名前・種類・値を読む（#83）
 *
 * openspec/specs の inspect-form 001〜006。0.44.0 までは、フォームに何が入っているかを
 * reader だけでは答えられず、エージェントは writer の fill_form のエラーの文と qpdf の出力から
 * 読んでいた（Grok Build の評価 G-51）。
 *
 * 値の形の正本は pdf-writer-mcp の listFields。tests/fixtures/forms/ の検体は writer の
 * fill_form で値を入れたもので、*.listFields.json はそのとき writer が返した値
 * （scripts/make-form-fixtures.mjs で作り直せる）。
 */

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import { LOCKED_TAGGED_TABLE } from './locked-specimens.js';

let client: Client;
const FORMS = resolve(import.meta.dirname, '../fixtures/forms');
const files: Record<string, string> = {};

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

/** オブジェクトを番号順に並べ、相互参照表を付けた PDF。`offsets` は各オブジェクトと xref の位置 */
function buildPdf(objects: Record<number, string>): {
  bytes: Buffer;
  offsets: Record<string, number>;
} {
  const parts: string[] = [];
  const offsets: Record<string, number> = {};
  let length = 0;
  const push = (s: string) => {
    parts.push(s);
    length += Buffer.byteLength(s, 'latin1');
  };
  push('%PDF-1.7\n');
  const numbers = Object.keys(objects)
    .map(Number)
    .sort((a, b) => a - b);
  const size = Math.max(...numbers) + 1;
  for (const n of numbers) {
    offsets[n] = length;
    push(`${n} 0 obj\n${objects[n]}\nendobj\n`);
  }
  offsets.xref = length;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let n = 1; n < size; n++) {
    push(
      offsets[n] === undefined
        ? '0000000000 65535 f \n'
        : `${String(offsets[n]).padStart(10, '0')} 00000 n \n`,
    );
  }
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${offsets.xref}\n%%EOF\n`);
  return { bytes: Buffer.from(parts.join(''), 'latin1'), offsets };
}

const PAGE = '/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << >>';
const ONOFF = '/AP << /N << /Yes 20 0 R /Off 20 0 R >> >>';

/** 2 ページ。親だけが /FT /Tx を持つテキスト、2 ページ目のチェックボックス（/AS /Off）、Opt つきラジオ */
function specimenObjects(acroFormExtra = ''): Record<number, string> {
  return {
    1: `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R 7 0 R 8 0 R] ${acroFormExtra} >> >>`,
    2: '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    3: `<< ${PAGE} /Annots [6 0 R 9 0 R 10 0 R] >>`,
    4: `<< ${PAGE} /Annots [7 0 R] >>`,
    // 親 user は /FT /Tx と /Ff 2（Required）を持ち、子 name は /T と /V だけ
    5: '<< /T (user) /FT /Tx /Ff 2 /Kids [6 0 R] >>',
    6: '<< /Type /Annot /Subtype /Widget /Parent 5 0 R /T (name) /V (Taro) /DV (Anon) /TU (Your name) /Rect [0 0 10 10] >>',
    // 2 ページ目のチェックボックス。/V /Yes と /AS /Off が食い違っても値は /V から読む
    7: `<< /Type /Annot /Subtype /Widget /T (agree) /FT /Btn /V /Yes /AS /Off ${ONOFF} /Rect [0 0 10 10] >>`,
    // ラジオ（/Ff 32768 = Radio）。/Opt [(red) (blue)]、状態の名前は /0・/1、/V /1
    8: '<< /T (color) /FT /Btn /Ff 32768 /Opt [(red) (blue)] /V /1 /Kids [9 0 R 10 0 R] >>',
    9: '<< /Type /Annot /Subtype /Widget /Parent 8 0 R /AS /Off /AP << /N << /0 20 0 R /Off 20 0 R >> >> /Rect [0 0 10 10] >>',
    10: '<< /Type /Annot /Subtype /Widget /Parent 8 0 R /AS /1 /AP << /N << /1 20 0 R /Off 20 0 R >> >> /Rect [0 0 10 10] >>',
    20: '<< /Length 0 >>\nstream\n\nendstream',
  };
}

async function call(args: Record<string, unknown>): Promise<{ text: string; body: Body }> {
  const result = (await client.callTool({ name: 'inspect_form', arguments: args })) as {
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

const json = (filePath: string) => call({ filePath, responseFormat: 'json' });
const field = (body: Body, name: string) =>
  (body.fields as Array<{ name: string }>).find((f) => f.name === name) as Body;

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'inspect-form-'));
  const write = (name: string, bytes: Uint8Array) => {
    files[name] = join(dir, `${name}.pdf`);
    writeFileSync(files[name], bytes);
  };
  const specimen = buildPdf(specimenObjects());
  write('specimen', specimen.bytes);
  write('xfa', buildPdf(specimenObjects('/XFA 20 0 R /NeedAppearances true')).bytes);
  // 子の /Kids が親を指す（循環）
  write(
    'cycle',
    buildPdf({
      1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] >> >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< ${PAGE} >>`,
      5: '<< /T (a) /FT /Tx /Kids [6 0 R] >>',
      6: '<< /T (b) /Parent 5 0 R /Kids [5 0 R 7 0 R] >>',
      7: '<< /T (c) /Parent 6 0 R /V (x) >>',
    }).bytes,
  );
  // /Fields [5 0 R] の 5 番の前で切る（startxref も無い）
  write('cut', specimen.bytes.subarray(0, specimen.offsets[5]));
  write(
    'noForm',
    buildPdf({
      1: '<< /Type /Catalog /Pages 2 0 R >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< ${PAGE} >>`,
    }).bytes,
  );
  // /V がテキストストリーム（§12.7.5.3）
  write(
    'streamValue',
    buildPdf({
      1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] >> >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< ${PAGE} /Annots [5 0 R] >>`,
      5: '<< /Type /Annot /Subtype /Widget /T (memo) /FT /Tx /V 6 0 R /Rect [0 0 10 10] >>',
      6: '<< /Length 11 >>\nstream\nHello world\nendstream',
    }).bytes,
  );
  // /Opt を祖先のフィールド group だけが持つラジオ（Table 230 の inheritable、#130）
  write(
    'inheritedOpt',
    buildPdf({
      1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] >> >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< ${PAGE} /Annots [7 0 R 8 0 R] >>`,
      5: '<< /T (group) /FT /Btn /Ff 32768 /Opt [(red) (blue)] /Kids [6 0 R] >>',
      6: '<< /T (color) /Parent 5 0 R /V /1 /Kids [7 0 R 8 0 R] >>',
      7: '<< /Type /Annot /Subtype /Widget /Parent 6 0 R /AS /Off /AP << /N << /0 20 0 R /Off 20 0 R >> >> /Rect [0 0 10 10] >>',
      8: '<< /Type /Annot /Subtype /Widget /Parent 6 0 R /AS /1 /AP << /N << /1 20 0 R /Off 20 0 R >> >> /Rect [0 0 10 10] >>',
      20: '<< /Length 0 >>\nstream\n\nendstream',
    }).bytes,
  );
  // /Opt を祖先だけが持つ選択フィールド（Table 234 は inheritable と書いていない）
  write(
    'choiceParentOpt',
    buildPdf({
      1: '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R] >> >>',
      2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      3: `<< ${PAGE} /Annots [6 0 R] >>`,
      5: '<< /T (group) /FT /Ch /Ff 131072 /Opt [(a) (b)] /Kids [6 0 R] >>',
      6: '<< /Type /Annot /Subtype /Widget /Parent 5 0 R /T (pick) /V (a) /Rect [0 0 10 10] >>',
    }).bytes,
  );
  write('locked', Buffer.from(LOCKED_TAGGED_TABLE.base64, 'base64'));

  const server = new McpServer({ name: 'inspect-form-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'inspect-form-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('SPEC-READER-INSPECT-FORM-001 inspect_form はフォームの終端フィールドを木の順に並べる', () => {
  it('SPEC-READER-INSPECT-FORM-001 入れ子のフィールド', async () => {
    const { body } = await json(join(FORMS, 'form-basic.pdf'));
    expect((body.fields as Array<{ name: string }>).map((f) => f.name)).toEqual([
      'user.name',
      'agree',
      'plan',
      'color',
    ]);
  });

  it('SPEC-READER-INSPECT-FORM-001 循環した木でも止まる', async () => {
    const { body } = await json(files.cycle);
    const names = (body.fields as Array<{ name: string }>).map((f) => f.name);
    expect(names).toEqual(['a.b.c']);
  });

  it('SPEC-READER-INSPECT-FORM-001 説明文はフォームのフィールドを読むツールと書き、他のサーバーのツール名を書かない', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'inspect_form');
    expect(tool?.description).toMatch(/^Read the fields of a PDF interactive form/);
    expect(tool?.description).not.toMatch(/fill_form|pdf-writer|writer/);
  });
});

describe('SPEC-READER-INSPECT-FORM-002 各フィールドに名前・種類・値・選択肢・フラグ・Widget を返す', () => {
  it('SPEC-READER-INSPECT-FORM-002 親から種類を継ぐ', async () => {
    const { body } = await json(files.specimen);
    const name = field(body, 'user.name');
    expect(name.kind).toBe('text');
    expect(name.flags).toEqual({ readOnly: false, required: true, noExport: false });
    expect(name.alternateName).toBe('Your name');
    expect(name.defaultValue).toBe('Anon');
  });

  it('SPEC-READER-INSPECT-FORM-002 Widget のページと外観の状態', async () => {
    const { body } = await json(files.specimen);
    const agree = field(body, 'agree');
    expect(agree.widgets).toEqual([{ objectNumber: 7, page: 2, appearanceState: 'Off' }]);
    expect(field(body, 'user.name').widgets[0].page).toBe(1);
  });
});

describe('SPEC-READER-INSPECT-FORM-003 値は fill_form に渡せる形で返す', () => {
  it('SPEC-READER-INSPECT-FORM-003 Opt のあるラジオ', async () => {
    const { body } = await json(files.specimen);
    const color = field(body, 'color');
    expect(color.value).toBe('blue');
    expect(color.options).toEqual(['red', 'blue']);
    expect(color.widgets.map((w: Body) => w.appearanceState)).toEqual(['Off', '1']);
  });

  it('SPEC-READER-INSPECT-FORM-003 ラジオの /Opt を祖先から継ぐ', async () => {
    const { body } = await json(files.inheritedOpt);
    const color = field(body, 'group.color');
    expect(color.kind).toBe('radio');
    expect(color.value).toBe('blue');
    expect(color.options).toEqual(['red', 'blue']);
  });

  it('SPEC-READER-INSPECT-FORM-003 選択フィールドの /Opt は祖先から継がない', async () => {
    const { body } = await json(files.choiceParentOpt);
    const pick = field(body, 'group.pick');
    expect(pick.kind).toBe('dropdown');
    expect(pick.value).toEqual(['a']);
    expect(pick.options).toEqual([]);
  });

  it('SPEC-READER-INSPECT-FORM-003 チェックボックスの値は /V から読む（/AS は appearanceState に並べるだけ）', async () => {
    const { body } = await json(files.specimen);
    expect(field(body, 'agree').value).toBe(true);
  });

  it('SPEC-READER-INSPECT-FORM-003 テキストストリームの値は中身を文字列で返す', async () => {
    const { body } = await json(files.streamValue);
    expect(field(body, 'memo').value).toBe('Hello world');
  });

  it('SPEC-READER-INSPECT-FORM-003 writer で書いた値が同じ形で読める', async () => {
    const { body } = await json(join(FORMS, 'form-filled.pdf'));
    expect(field(body, 'user.name').value).toBe('Taro Yamada');
    expect(field(body, 'agree').value).toBe(true);
    expect(field(body, 'plan').value).toEqual(['Pro']);
    expect(field(body, 'color').value).toBe('blue');
  });

  it.each(['form-basic', 'form-filled', 'form-refilled'])(
    'SPEC-READER-INSPECT-FORM-003 %s は writer の listFields と同じ値・選択肢・フラグ',
    async (name) => {
      const expected = JSON.parse(
        readFileSync(join(FORMS, `${name}.listFields.json`), 'utf8'),
      ) as Array<{
        name: string;
        kind: string;
        value?: unknown;
        options?: string[];
        readOnly: boolean;
        required: boolean;
      }>;
      const { body } = await json(join(FORMS, `${name}.pdf`));
      const actual = (body.fields as Body[]).map((f) => ({
        name: f.name,
        kind: f.kind,
        // writer は選ばれていないラジオを "" で返す。reader は null（003）
        value: f.kind === 'radio' && f.value === null ? '' : f.value,
        options: f.options,
        readOnly: f.flags.readOnly,
        required: f.flags.required,
      }));
      expect(actual).toEqual(
        expected.map((e) => ({
          name: e.name,
          kind: e.kind,
          value: e.value,
          options: e.options,
          readOnly: e.readOnly,
          required: e.required,
        })),
      );
    },
  );
});

describe('SPEC-READER-INSPECT-FORM-004 文書全体の項目と、読めた範囲を返す', () => {
  it('SPEC-READER-INSPECT-FORM-004 XFA を持つ文書', async () => {
    const { body } = await json(files.xfa);
    expect(body.hasXfa).toBe(true);
    expect(body.needAppearances).toBe(true);
    expect(body.scope.formFields).toEqual({ status: 'read' });
  });

  it('SPEC-READER-INSPECT-FORM-004 XFA も NeedAppearances も無い文書', async () => {
    const { body } = await json(files.specimen);
    expect(body.totalFields).toBe(3);
    expect(body.hasXfa).toBe(false);
    expect(body.needAppearances).toBe(false);
  });
});

describe('SPEC-READER-INSPECT-FORM-005 読めなかったときはフィールドの数を null にする', () => {
  it('SPEC-READER-INSPECT-FORM-005 フィールドの前で切れたファイル', async () => {
    const { body } = await json(files.cut);
    expect(body.totalFields).toBeNull();
    expect(body.fields).toBeNull();
    expect(body.scope.formFields.status).toBe('failed');
    expect(body.scope.formFields.code).toBe('INVALID_PDF');
    expect(body.scope.formFields.missingObjects).toEqual([5, 7, 8]);
  });

  it('SPEC-READER-INSPECT-FORM-005 鍵を導けない暗号化文書', async () => {
    const { body } = await json(files.locked);
    expect(body.totalFields).toBeNull();
    expect(body.scope.formFields.code).toBe('ENCRYPTED_PDF');
  });

  it('SPEC-READER-INSPECT-FORM-005 markdown でも数を書かない', async () => {
    const { text } = await call({ filePath: files.cut });
    expect(text).toContain('not counted');
    expect(text).not.toContain('No form fields found');
  });
});

describe('SPEC-READER-INSPECT-FORM-006 フォームが無い文書は 0 件と答える', () => {
  it('SPEC-READER-INSPECT-FORM-006 フォームの無い文書', async () => {
    const { body } = await json(files.noForm);
    expect(body.totalFields).toBe(0);
    expect(body.fields).toEqual([]);
    expect(body.hasXfa).toBe(false);
    expect(body.scope.formFields).toEqual({ status: 'read' });
  });
});
