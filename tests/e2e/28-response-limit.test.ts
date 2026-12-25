/**
 * 28 - 応答の上限を、JSON を壊さずに守る（openspec/specs/response-limit・#69）
 *
 * 0.29.0 までは、JSON の応答も先頭から 25,000 文字で切って Markdown の注記を足していた。
 * 切られた応答は JSON.parse が失敗し、注記は pages を持たないツールにも pages を案内していた。
 */
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { CHARACTER_LIMIT } from '../../src/constants.js';
import { registerAllTools } from '../../src/tools/index.js';
import {
  createLongResponseSpecimens,
  type LongResponseSpecimens,
} from './long-response-specimens.js';

let client: Client;
let specimens: LongResponseSpecimens;

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((c) => c.type === 'text')?.text ?? '';
  return { isError: result.isError === true, text };
}

beforeAll(async () => {
  specimens = await createLongResponseSpecimens();
  const server = new McpServer({ name: 'test', version: '0.0.0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientTransport);
});

describe('28 - response limit', () => {
  it('SPEC-READER-RESPONSE-LIMIT-009: 上限を超える JSON は要素の境目で切り、JSON として読める', async () => {
    const { isError, text } = await call('read_text', {
      filePath: specimens.manyPages,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
    const body = JSON.parse(text);
    expect(body.truncation.truncated).toBe(true);
    expect(body.truncation.path).toBe('pages');
    expect(body.truncation.total).toBe(30);
    expect(body.truncation.returned).toBe(body.pages.length);
    expect(body.pages.length).toBeGreaterThan(0);
    expect(body.pages.length).toBeLessThan(30);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 読んだが返していないページを omittedPages と射程に書き、案内に同じ範囲を書く', async () => {
    const body = JSON.parse(
      (await call('read_text', { filePath: specimens.manyPages, responseFormat: 'json' })).text,
    );
    const n = body.pages.length;
    expect(body.truncation.omittedPages).toBe(`${n + 1}-30`);
    expect(body.scope.notReturnedPages).toBe(`${n + 1}-30`);
    expect(body.truncation.hint).toContain(`pages: "${n + 1}-30"`);
    // 案内どおりに呼ぶと、返していなかったページが返る
    const rest = JSON.parse(
      (
        await call('read_text', {
          filePath: specimens.manyPages,
          pages: body.truncation.omittedPages,
          responseFormat: 'json',
        })
      ).text,
    );
    expect(rest.pages[0].page).toBe(n + 1);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: 要素 1 つでも収まらないときは、その 1 つを残し文字列を短くした長さを書く', async () => {
    const { text } = await call('read_text', {
      filePath: specimens.onePageHuge,
      responseFormat: 'json',
    });
    expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
    const body = JSON.parse(text);
    expect(body.pages).toHaveLength(1);
    expect(body.truncation.cutStrings[0].path).toBe('pages[0].text');
    expect(body.truncation.cutStrings[0].returnedChars).toBe(body.pages[0].text.length);
    expect(body.truncation.cutStrings[0].totalChars).toBeGreaterThan(CHARACTER_LIMIT);
  });

  it('SPEC-READER-RESPONSE-LIMIT-009: ページを読んだことを言わない要素では omittedPages を書かない', async () => {
    const { text } = await call('inspect_catalog', {
      filePath: specimens.manyBookmarks,
      maxOutlineItems: 500,
      responseFormat: 'json',
    });
    expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
    const body = JSON.parse(text);
    expect(body.truncation.path).toBe('outlines.items');
    expect(body.truncation.total).toBe(400);
    expect(body.outlines.items).toHaveLength(body.truncation.returned);
    expect(body.outlines.count).toBe(400);
    expect(body.truncation.omittedPages).toBeUndefined();
  });

  it('SPEC-READER-RESPONSE-LIMIT-002: pages を持たないツールは pages を案内せず、そのツールで取れる手を書く', async () => {
    const json = JSON.parse(
      (
        await call('inspect_catalog', {
          filePath: specimens.manyBookmarks,
          maxOutlineItems: 500,
          responseFormat: 'json',
        })
      ).text,
    );
    expect(json.truncation.hint).toContain(
      `outlineStart: ${json.outlines.start + json.truncation.returned}`,
    );
    expect(json.truncation.hint).toContain(`maxOutlineItems: ${json.truncation.returned}`);
    expect(json.truncation.hint).not.toContain('pages:');
    const md = await call('inspect_catalog', {
      filePath: specimens.manyBookmarks,
      maxOutlineItems: 500,
    });
    // 400 項目の Markdown は上限を超える（約 25,800 文字）。切られていなければ検体が弱い
    expect(md.text).toContain('Response truncated');
    expect(md.text).toContain('maxOutlineItems');
    expect(md.text).toContain('outlineStart');
    expect(md.text).not.toContain('Use page range parameters');
  });

  it('SPEC-READER-RESPONSE-LIMIT-002: inspect_catalog の JSON の案内どおりに outlineStart を渡すと、返していなかった次の項目から返る', async () => {
    const first = JSON.parse(
      (
        await call('inspect_catalog', {
          filePath: specimens.manyBookmarks,
          maxOutlineItems: 500,
          responseFormat: 'json',
        })
      ).text,
    );
    const next = /outlineStart: (\d+)/.exec(first.truncation.hint);
    expect(next).not.toBeNull();
    const rest = JSON.parse(
      (
        await call('inspect_catalog', {
          filePath: specimens.manyBookmarks,
          maxOutlineItems: 500,
          outlineStart: Number(next?.[1]),
          responseFormat: 'json',
        })
      ).text,
    );
    const lastReturned = first.outlines.items[first.outlines.items.length - 1].title;
    const n = Number(/Chapter (\d+) /.exec(lastReturned)?.[1]);
    expect(rest.outlines.items[0].title).toContain(`Chapter ${n + 1} `);
  });

  it('SPEC-READER-RESPONSE-LIMIT-002: pages を持つツールの Markdown の注記は pages を案内する', async () => {
    const { text } = await call('read_text', { filePath: specimens.manyPages });
    expect(text).toContain('Response truncated');
    expect(text).toContain('read_text again with a narrower pages range');
  });
  it('SPEC-READER-RESPONSE-LIMIT-003: ページ番号をキーに持つオブジェクトはキーの境目で切り、ほかの項目を返す', async () => {
    const { isError, text } = await call('inspect_annotations', {
      filePath: specimens.manyEmptyPages,
      responseFormat: 'json',
    });
    expect(isError).toBe(false);
    expect(text.length).toBeLessThanOrEqual(CHARACTER_LIMIT);
    const body = JSON.parse(text);
    expect(body.totalAnnotations).toBe(0);
    expect(body.hasLinks).toBe(false);
    expect(body.truncation.path).toBe('byPage');
    expect(body.truncation.total).toBe(3000);
    const n = Object.keys(body.byPage).length;
    expect(body.truncation.returned).toBe(n);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(3000);
  });

  it('SPEC-READER-RESPONSE-LIMIT-003: 返していないキーを omittedPages に書き、案内に同じ範囲を書く', async () => {
    const body = JSON.parse(
      (
        await call('inspect_annotations', {
          filePath: specimens.manyEmptyPages,
          responseFormat: 'json',
        })
      ).text,
    );
    const n = Object.keys(body.byPage).length;
    expect(body.truncation.omittedPages).toBe(`${n + 1}-3000`);
    expect(body.truncation.hint).toContain(`pages: "${n + 1}-3000"`);
    const rest = JSON.parse(
      (
        await call('inspect_annotations', {
          filePath: specimens.manyEmptyPages,
          pages: body.truncation.omittedPages,
          responseFormat: 'json',
        })
      ).text,
    );
    expect(Number(Object.keys(rest.byPage)[0])).toBe(n + 1);
  });
});
