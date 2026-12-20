/**
 * 40 - 2 段の大きさの上限（openspec/specs/common-errors の 014・015・016。pdf-agent-stack#74）
 *
 * 0.42.0 までは、基準（`PDF_READER_MAX_FILE_SIZE_MB`）を超えるファイルを全体を読む読みで
 * 処理するには、サーバーを起動する設定を変えて起動し直すしかなかった。0.43.0 から、
 * `allowLargeFile: true` の呼び出しに限り、天井（`PDF_READER_MAX_FILE_SIZE_CEILING_MB`、
 * 既定 1 GiB）まで読む。
 *
 * 基準を 1 MiB に下げ、ここで組み立てた 1.2 MiB の PDF で確かめる。
 */

import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fileSizeCeilingBytes } from '../../src/constants.js';
import { registerAllTools } from '../../src/tools/index.js';
import { SPARSE_TEXT, writeSparsePdf } from './sparse-pdf.js';

const FILE_ENV = 'PDF_READER_MAX_FILE_SIZE_MB';
const CEILING_ENV = 'PDF_READER_MAX_FILE_SIZE_CEILING_MB';
const MIB = 1024 * 1024;

let client: Client;
let big = '';
let bigSize = 0;
let taggedBig = '';
let broken = '';
let small = '';
const saved = { file: process.env[FILE_ENV], ceiling: process.env[CEILING_ENV] };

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

function setEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

/** 本文の先頭の 1 行と、残り */
function splitFirstLine(text: string): [string, string] {
  const at = text.indexOf('\n\n');
  return at === -1 ? [text, ''] : [text.slice(0, at), text.slice(at + 2)];
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'two-stage-size-limit-'));
  big = join(dir, 'big.pdf');
  writeSparsePdf(big, Math.floor(1.2 * MIB));
  bigSize = statSync(big).size;
  taggedBig = join(dir, 'tagged.pdf');
  writeSparsePdf(taggedBig, Math.floor(1.2 * MIB), { tagged: true });
  broken = join(dir, 'broken.pdf');
  writeSparsePdf(broken, Math.floor(1.2 * MIB), { brokenStartxref: true });
  small = join(dir, 'small.pdf');
  writeSparsePdf(small, 1024);

  const server = new McpServer({ name: 'two-stage-size-limit-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'two-stage-size-limit-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterEach(() => {
  setEnv(FILE_ENV, saved.file);
  setEnv(CEILING_ENV, saved.ceiling);
});

afterAll(async () => {
  await client?.close();
});

describe('SPEC-READER-COMMON-ERRORS-014 基準を超えるファイルは allowLargeFile で 1 回ごとに承諾して読む', () => {
  it('SPEC-READER-COMMON-ERRORS-014 allowLargeFile を付けると基準を超えるファイルを読む', async () => {
    // 対照: 基準を上げて渡した場合
    setEnv(FILE_ENV, '2');
    const raised = await call('summarize', { filePath: taggedBig });
    expect(raised.isError, raised.text).toBe(false);

    setEnv(FILE_ENV, '1');
    const res = await call('summarize', { filePath: taggedBig, allowLargeFile: true });
    expect(res.isError, res.text).toBe(false);
    const [first, rest] = splitFirstLine(res.text);
    expect(first).toContain('allowLargeFile');
    expect(first).toContain(`${statSync(taggedBig).size.toLocaleString('en-US')} bytes`);
    expect(first).toContain('1,048,576 bytes');
    expect(first).toContain('consent');
    expect(first).not.toContain('\n');
    expect(rest).toBe(raised.text);
  });

  it('SPEC-READER-COMMON-ERRORS-014 承諾は次の呼び出しに持ち越さない', async () => {
    setEnv(FILE_ENV, '1');
    const allowed = await call('summarize', { filePath: taggedBig, allowLargeFile: true });
    expect(allowed.isError, allowed.text).toBe(false);
    const res = await call('summarize', { filePath: taggedBig });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
  });

  it('SPEC-READER-COMMON-ERRORS-014 JSON の応答は最上位に largeFile を置く', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', {
      filePath: big,
      allowLargeFile: true,
      responseFormat: 'json',
    });
    expect(res.isError, res.text).toBe(false);
    expect(res.body.largeFile).toEqual({
      sizeBytes: bigSize,
      limitBytes: MIB,
      ceilingBytes: 1024 * MIB,
      consent: 'argument',
    });
    expect(res.text).toContain(SPARSE_TEXT);
  });

  it('SPEC-READER-COMMON-ERRORS-014 基準以下のファイルの応答には何も足さない', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', {
      filePath: small,
      allowLargeFile: true,
      responseFormat: 'json',
    });
    expect(res.isError, res.text).toBe(false);
    expect(res.body).not.toHaveProperty('largeFile');
    const md = await call('read_text', { filePath: small, allowLargeFile: true });
    expect(md.text).not.toContain('allowLargeFile');
  });

  it('SPEC-READER-COMMON-ERRORS-014 全オブジェクトを解析する読みと、相互参照表を組み直す読みにも当たる', async () => {
    setEnv(FILE_ENV, '1');
    const cases: Array<[string, Record<string, unknown>]> = [
      ['inspect_structure', { filePath: big }],
      ['compare_structure', { filePath1: small, filePath2: big }],
      ['get_page_count', { filePath: broken }],
      ['inspect_catalog', { filePath: broken }],
    ];
    for (const [name, args] of cases) {
      const refused = await call(name, args);
      expect(refused.body?.code, `${name}: ${refused.text}`).toBe('FILE_TOO_LARGE');
      // 016 の手と detail を、compare_structure も 1 つのファイルのときと同じに返す
      // （0.42.0 の compare_structure は next_actions が無く、detail が cause だけだった）
      expect(
        (refused.body.next_actions as Body[]).map((a) => a.action),
        `${name}: ${refused.text}`,
      ).toEqual(['allow_large_file', 'raise_size_limit']);
      expect(refused.body.detail.ceilingBytes, name).toBe(1073741824);
      const res = await call(name, { ...args, allowLargeFile: true });
      expect(res.isError, `${name}: ${res.text}`).toBe(false);
      expect(res.text, name).toContain('allowLargeFile');
    }
  });

  it('SPEC-READER-COMMON-ERRORS-014 read_url は allowLargeFile を受け取らない', async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      const properties = Object.keys(
        (tool.inputSchema as { properties?: Record<string, unknown> }).properties ?? {},
      );
      if (tool.name === 'read_url') expect(properties, tool.name).not.toContain('allowLargeFile');
      else expect(properties, tool.name).toContain('allowLargeFile');
    }
  });
});

describe('SPEC-READER-COMMON-ERRORS-016 allowLargeFile が無いときの FILE_TOO_LARGE は、呼び直す手を pages の手の次に案内する', () => {
  it('SPEC-READER-COMMON-ERRORS-016 pages を渡せるツールは pages の手を先に案内する', async () => {
    setEnv(FILE_ENV, '1');
    const res = await call('read_text', { filePath: big });
    expect(res.isError).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    const actions = res.body.next_actions as Body[];
    expect(actions.map((a) => a.action)).toEqual([
      'read_text',
      'allow_large_file',
      'raise_size_limit',
    ]);
    expect(actions[0].example.pages).toBe('1');
    expect(actions[1].example).toEqual({ arguments: { allowLargeFile: true } });
    expect(res.body.detail.ceilingBytes).toBe(1073741824);
  });

  it('SPEC-READER-COMMON-ERRORS-016 案内された引数を足すと読める', async () => {
    setEnv(FILE_ENV, '1');
    const refused = await call('read_text', { filePath: big });
    const allow = (refused.body.next_actions as Body[]).find(
      (a) => a.action === 'allow_large_file',
    );
    const res = await call('read_text', { filePath: big, ...allow.example.arguments });
    expect(res.isError, res.text).toBe(false);
    expect(res.text).toContain(SPARSE_TEXT);
  });
});

describe('SPEC-READER-COMMON-ERRORS-015 天井は環境変数で決め、allowLargeFile でも超えない', () => {
  it('SPEC-READER-COMMON-ERRORS-015 天井を超えるファイルは allowLargeFile でも断る', async () => {
    setEnv(FILE_ENV, '1');
    setEnv(CEILING_ENV, '1');
    const res = await call('summarize', { filePath: taggedBig, allowLargeFile: true });
    expect(res.isError, res.text).toBe(true);
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect(res.body.retryable).toBe(true);
    expect(res.body.detail.reason).toBe('OVER_CEILING');
    expect(res.body.detail.ceilingBytes).toBe(1048576);
    expect(res.body.detail.ceilingEnvVar).toBe(CEILING_ENV);
    const actions = res.body.next_actions as Body[];
    expect(actions.map((a) => a.action)).toEqual(['raise_size_ceiling']);
    expect(actions[0].example).toEqual({ env: { [CEILING_ENV]: '2' } });

    // 2 つのファイルを読む compare_structure も、同じ detail と手を返す
    const compared = await call('compare_structure', {
      filePath1: small,
      filePath2: big,
      allowLargeFile: true,
    });
    expect(compared.body.code, compared.text).toBe('FILE_TOO_LARGE');
    expect(compared.body.detail.reason, compared.text).toBe('OVER_CEILING');
    expect((compared.body.next_actions as Body[]).map((a) => a.action)).toEqual([
      'raise_size_ceiling',
    ]);
  });

  it('SPEC-READER-COMMON-ERRORS-015 天井を超えても pages を渡せるツールは pages の手を先に案内する', async () => {
    setEnv(FILE_ENV, '1');
    setEnv(CEILING_ENV, '1');
    const res = await call('read_text', { filePath: big, allowLargeFile: true });
    expect(res.body.code).toBe('FILE_TOO_LARGE');
    expect((res.body.next_actions as Body[]).map((a) => a.action)).toEqual([
      'read_text',
      'raise_size_ceiling',
    ]);
  });

  it('SPEC-READER-COMMON-ERRORS-015 案内された天井にすると読める', async () => {
    setEnv(FILE_ENV, '1');
    setEnv(CEILING_ENV, '1');
    const refused = await call('summarize', { filePath: taggedBig, allowLargeFile: true });
    setEnv(CEILING_ENV, refused.body.next_actions[0].example.env[CEILING_ENV]);
    const res = await call('summarize', { filePath: taggedBig, allowLargeFile: true });
    expect(res.isError, res.text).toBe(false);
  });

  it('SPEC-READER-COMMON-ERRORS-015 設定が無いときの天井は 1 GiB', () => {
    setEnv(FILE_ENV, undefined);
    setEnv(CEILING_ENV, undefined);
    expect(fileSizeCeilingBytes()).toBe(1073741824);
    for (const value of ['', 'abc', '0', '-5']) {
      setEnv(CEILING_ENV, value);
      expect(fileSizeCeilingBytes(), value).toBe(1073741824);
    }
  });

  it('SPEC-READER-COMMON-ERRORS-015 基準より小さい天井は基準にそろえる', () => {
    setEnv(FILE_ENV, '300');
    setEnv(CEILING_ENV, '100');
    expect(fileSizeCeilingBytes()).toBe(314572800);
  });
});
