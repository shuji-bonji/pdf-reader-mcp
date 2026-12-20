/**
 * inspect_annotations の外観（#93、SPEC-READER-INSPECT-ANNOTATIONS-005〜008）。
 * /AP の N・R・D の形、N のサブ辞書のキー、/AS、R・D が N と同じオブジェクトか、
 * 読めない参照を unreadable と書くこと、hasAppearance が変わらないことを確かめる。
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';

let client: Client;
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
const STREAM =
  '<< /Type /XObject /Subtype /Form /BBox [0 0 10 10] /Length 0 >>\nstream\n\nendstream';

/** 1 ページに注釈を並べた文書。annots は注釈の本文、extra は追加のオブジェクト（番号 → 本文） */
function annotsPdf(
  annots: string[],
  extra: Record<number, string> = {},
): ReturnType<typeof buildPdf> {
  const objects: Record<number, string> = {
    1: '<< /Type /Catalog /Pages 2 0 R >>',
    2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    3: `<< ${PAGE} /Annots [${annots.map((_, i) => `${30 + i} 0 R`).join(' ')}] >>`,
    10: STREAM,
    11: STREAM,
    ...extra,
  };
  annots.forEach((body, i) => {
    objects[30 + i] = body;
  });
  return buildPdf(objects);
}

const RECT = '/Rect [0 0 10 10]';

async function annotations(filePath: string): Promise<Body[]> {
  const result = (await client.callTool({
    name: 'inspect_annotations',
    arguments: { filePath, responseFormat: 'json' },
  })) as { content: Array<{ type: string; text?: string }> };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return JSON.parse(text).annotations;
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'annotation-appearance-'));
  const write = (name: string, bytes: Uint8Array) => {
    files[name] = join(dir, `${name}.pdf`);
    writeFileSync(files[name], bytes);
  };
  write(
    'normalOnly',
    annotsPdf([`<< /Type /Annot /Subtype /Square ${RECT} /AP << /N 10 0 R >> >>`]).bytes,
  );
  write(
    'checkbox',
    annotsPdf([
      `<< /Type /Annot /Subtype /Widget /FT /Btn /T (c) ${RECT} /AS /Yes /AP << /N << /Yes 10 0 R /Off 11 0 R >> /D << /Yes 10 0 R /Off 11 0 R >> >> >>`,
    ]).bytes,
  );
  write('link', annotsPdf([`<< /Type /Annot /Subtype /Link ${RECT} >>`]).bytes);
  write(
    'stateMissing',
    annotsPdf([
      `<< /Type /Annot /Subtype /Widget /FT /Btn /T (c) ${RECT} /AS /On /AP << /N << /Yes 10 0 R /Off 11 0 R >> >> >>`,
    ]).bytes,
  );
  write(
    'stamp',
    annotsPdf([`<< /Type /Annot /Subtype /Stamp ${RECT} /AP << /N 10 0 R >> >>`]).bytes,
  );
  write(
    'downSame',
    annotsPdf([
      `<< /Type /Annot /Subtype /Square ${RECT} /AP << /N 10 0 R /D 10 0 R /R 11 0 R >> >>`,
    ]).bytes,
  );
  // 相互参照表の無いファイル（startxref が表を指さないので、作り直して読む）で、/N 99 0 R の 99 番が無い
  const broken = annotsPdf([`<< /Type /Annot /Subtype /Square ${RECT} /AP << /N 99 0 R >> >>`]);
  write(
    'missingNormal',
    Buffer.concat([
      broken.bytes.subarray(0, broken.offsets.xref),
      Buffer.from('trailer\n<< /Size 31 /Root 1 0 R >>\nstartxref\n999999\n%%EOF\n', 'latin1'),
    ]),
  );
  // 相互参照表のあるファイルで、/N 99 0 R の 99 番が無い（§7.3.10 では null＝無い）
  write(
    'nullNormal',
    annotsPdf([`<< /Type /Annot /Subtype /Square ${RECT} /AP << /N 99 0 R >> >>`]).bytes,
  );

  const server = new McpServer({ name: 'annotation-appearance-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'annotation-appearance-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-005 注釈ごとに外観辞書の N・R・D の形を返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-005 N だけを持つ Square 注釈', async () => {
    const [a] = await annotations(files.normalOnly);
    expect(a.appearance.normal).toBe('stream');
    expect(a.appearance.rollover).toBe('absent');
    expect(a.appearance.down).toBe('absent');
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-005 N がサブ辞書のチェックボックス', async () => {
    const [a] = await annotations(files.checkbox);
    expect(a.appearance.normal).toBe('subdict');
    expect(a.appearance.down).toBe('subdict');
    expect(a.appearance.rollover).toBe('absent');
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-005 /AP の無い Link 注釈', async () => {
    const [a] = await annotations(files.link);
    expect(a.subtype).toBe('Link');
    expect(a.appearance).toBeNull();
  });
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-006 外観の状態の名前と、N のサブ辞書のキーを返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-006 入の状態のチェックボックス', async () => {
    const [a] = await annotations(files.checkbox);
    expect(a.appearanceState).toBe('Yes');
    expect(a.appearance.states).toEqual(['Yes', 'Off']);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-006 AS の状態の外観が無い', async () => {
    const [a] = await annotations(files.stateMissing);
    expect(a.appearanceState).toBe('On');
    expect(a.appearance.states).toEqual(['Yes', 'Off']);
    // 合否の項目を置かない（pdf-verify-mcp#48 の範囲）
    expect(Object.keys(a.appearance).sort()).toEqual(
      ['down', 'normal', 'rollover', 'sameAsNormal', 'states'].sort(),
    );
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-006 N がストリームの注釈', async () => {
    const [a] = await annotations(files.stamp);
    expect(a.appearanceState).toBeNull();
    expect(a.appearance.states).toBeNull();
  });
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-007 R と D が N と同じオブジェクトかを別々に返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-007 D が N と同じストリームを指す', async () => {
    const [a] = await annotations(files.downSame);
    expect(a.appearance.sameAsNormal).toEqual({ rollover: false, down: true });
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-007 R と D の無い注釈', async () => {
    const [a] = await annotations(files.normalOnly);
    expect(a.appearance.sameAsNormal).toEqual({ rollover: null, down: null });
  });
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-008 外観はファイルの注釈辞書から読み、読めない参照を無いと書かない', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-008 N の参照先が無い', async () => {
    const [a] = await annotations(files.missingNormal);
    expect(a.appearance.normal).toBe('unreadable');
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-008 相互参照表のあるファイルで参照先が無いときは absent', async () => {
    const [a] = await annotations(files.nullNormal);
    expect(a.appearance.normal).toBe('absent');
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-008 hasAppearance は変わらない', async () => {
    const fixture = resolve(import.meta.dirname, '../fixtures/annotated.pdf');
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const parsed = await getDocument({ data: new Uint8Array(readFileSync(fixture)), verbosity: 0 })
      .promise;
    const expected: boolean[] = [];
    for (let n = 1; n <= parsed.numPages; n++) {
      const page = await parsed.getPage(n);
      for (const annot of await page.getAnnotations({ intent: 'any' })) {
        expected.push(annot.hasAppearance === true);
      }
    }
    await parsed.destroy();
    const got = (await annotations(fixture)).map((a) => a.hasAppearance);
    expect(expected.length).toBeGreaterThan(0);
    expect(got).toEqual(expected);
  });
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-006 markdown にも外観の状態を書く', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-006 markdown の表に /AS と N のキーが出る', async () => {
    const result = (await client.callTool({
      name: 'inspect_annotations',
      arguments: { filePath: files.stateMissing },
    })) as { content: Array<{ type: string; text?: string }> };
    const text = result.content.find((c) => c.type === 'text')?.text ?? '';
    expect(text).toContain('## Appearance States');
    expect(text).toContain('| 1 | Widget | On | Yes, Off | subdict / absent / absent |');
  });
});
