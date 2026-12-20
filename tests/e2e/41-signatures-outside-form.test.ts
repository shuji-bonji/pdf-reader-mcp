/**
 * 41 - フォームの木の外にある署名（openspec/specs/inspect-signatures の 002・003。#122）
 *
 * 0.43.0 までの inspect_signatures は、/AcroForm の /Fields から届く署名フィールドだけを読み、
 * /AcroForm の無い署名付きの文書を「No AcroForm found in the document.」とだけ答えていた。
 * 同じ文書を pdf-writer-mcp と pdf-verify-mcp は署名 1 件と数える。
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerAllTools } from '../../src/tools/index.js';
import {
  allInsideSpecimen,
  noAcroFormSpecimen,
  partlyOutsideSpecimen,
} from './signatures-outside-form-specimens.js';

let client: Client;
const files = { noAcroForm: '', partlyOutside: '', allInside: '' };

// biome-ignore lint/suspicious/noExplicitAny: 応答の形そのものを検査する
type Body = any;

async function call(args: Record<string, unknown>): Promise<{ text: string; body: Body }> {
  const result = (await client.callTool({ name: 'inspect_signatures', arguments: args })) as {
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
  const dir = mkdtempSync(join(tmpdir(), 'signatures-outside-form-'));
  files.noAcroForm = join(dir, 'no-acroform.pdf');
  writeFileSync(files.noAcroForm, noAcroFormSpecimen());
  files.partlyOutside = join(dir, 'partly-outside.pdf');
  writeFileSync(files.partlyOutside, partlyOutsideSpecimen());
  files.allInside = join(dir, 'all-inside.pdf');
  writeFileSync(files.allInside, allInsideSpecimen());

  const server = new McpServer({ name: 'signatures-outside-form-test', version: '0' });
  registerAllTools(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'signatures-outside-form-test', version: '0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client?.close();
});

describe('SPEC-READER-INSPECT-SIGNATURES-002 フォームの木から届かない署名のウィジェットを別に並べる', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-002 AcroForm の無い文書の署名を並べる', async () => {
    const { body } = await call({ filePath: files.noAcroForm, responseFormat: 'json' });
    expect(body.totalFields).toBe(0);
    expect(body.signaturesOutsideForm).toHaveLength(1);
    expect(body.signaturesOutsideForm[0]).toMatchObject({
      page: 1,
      objectNumber: 10,
      fieldName: 'Signature1',
      isSigned: true,
      signerName: 'Alice',
      subFilter: 'adbe.pkcs7.detached',
    });
  });

  it('SPEC-READER-INSPECT-SIGNATURES-002 Fields から届かない署名のウィジェットだけを並べる', async () => {
    const { body } = await call({ filePath: files.partlyOutside, responseFormat: 'json' });
    expect(body.totalFields).toBe(1);
    expect(body.fields[0].fieldName).toBe('Inside');
    expect(body.signaturesOutsideForm).toHaveLength(1);
    expect(body.signaturesOutsideForm[0]).toMatchObject({
      page: 2,
      objectNumber: 20,
      fieldName: 'Outside',
      isSigned: true,
      signerName: 'Bob',
    });
  });

  it('SPEC-READER-INSPECT-SIGNATURES-002 木の外に署名が無ければ空にする', async () => {
    const { body } = await call({ filePath: files.allInside, responseFormat: 'json' });
    expect(body.totalFields).toBe(1);
    expect(body.signaturesOutsideForm).toEqual([]);
    expect(body.note).not.toMatch(/signaturesOutsideForm/);
  });
});

describe('SPEC-READER-INSPECT-SIGNATURES-003 木の外の署名があることを note に書く', () => {
  it('SPEC-READER-INSPECT-SIGNATURES-003 AcroForm の無い署名付きの文書', async () => {
    const { body } = await call({ filePath: files.noAcroForm, responseFormat: 'json' });
    expect(body.note).toMatch(/No AcroForm/);
    expect(body.note).toMatch(/signaturesOutsideForm/);
    expect(body.note).toMatch(/\b1\b/);
    expect(body.note).not.toBe('No AcroForm found in the document.');

    // markdown の応答にも並ぶ
    const { text } = await call({ filePath: files.noAcroForm });
    expect(text).toContain('Signature Widgets Outside the Form');
    expect(text).toContain('Signature1 (page 1, object 10)');
  });
});
