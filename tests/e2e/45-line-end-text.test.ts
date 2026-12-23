/**
 * 45 - 行の最後の項目の文字を返す（#136）
 *
 * pdf.js の getTextContent() は、行が変わるときに書きかけの文字列があれば、その項目に
 * `hasEOL: true` を付けて返す。0.47.0 までは、その項目を文字の無い改行の印として扱い、
 * 行の最後の文字列を返していなかった。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractTextWithScope, searchText } from '../../src/services/pdfjs-service.js';
import { extractStructuredText, extractTables } from '../../src/services/struct-tree-service.js';
import { FOUR_LINES, type LineEndSpecimen, lineEndSpecimen } from './line-end-specimens.js';

const dir = mkdtempSync(join(tmpdir(), 'line-end-text-'));
const write = (name: string, spec: LineEndSpecimen): string => {
  const path = join(dir, `${name}.pdf`);
  writeFileSync(path, lineEndSpecimen(spec));
  return path;
};

/** Issue #136 の再現用の文書 */
const fourLines = write('four-lines', { content: FOUR_LINES });

/** MCID 0 が 3 行（基線の y は 720・706・692）、MCID 1 が 1 行の段落 */
const paragraph = write('paragraph', {
  content: [
    '/P <</MCID 0>> BDC BT /F1 12 Tf 14 TL 72 720 Td (Alpha line one) Tj T* (Bravo line two) Tj T* (Charlie three) Tj ET EMC',
    '/P <</MCID 1>> BDC BT /F1 12 Tf 72 600 Td (Second para) Tj ET EMC',
  ].join('\n'),
  elems: { p1: { role: 'P' }, p2: { role: 'P' } },
  mcids: ['p1', 'p2'],
});

/** 2 行 2 列の表。1 行目の最初のセルと 2 行目の最後のセルが 2 行の内容を持つ */
const table = write('table', {
  content: [
    '/TD <</MCID 0>> BDC BT /F1 12 Tf 14 TL 72 720 Td (Cell one top) Tj T* (Cell one bottom) Tj ET EMC',
    '/TD <</MCID 1>> BDC BT /F1 12 Tf 300 720 Td (Cell two) Tj ET EMC',
    '/TD <</MCID 2>> BDC BT /F1 12 Tf 72 680 Td (Row two a) Tj ET EMC',
    '/TD <</MCID 3>> BDC BT /F1 12 Tf 14 TL 300 680 Td (Row two b top) Tj T* (Row two b bottom) Tj ET EMC',
  ].join('\n'),
  elems: {
    t: { role: 'Table' },
    r1: { role: 'TR', parent: 't' },
    r2: { role: 'TR', parent: 't' },
    a: { role: 'TD', parent: 'r1' },
    b: { role: 'TD', parent: 'r1' },
    c: { role: 'TD', parent: 'r2' },
    d: { role: 'TD', parent: 'r2' },
  },
  mcids: ['a', 'b', 'c', 'd'],
});

/** MCID 0（2 行）を /ActualText で置き換え、MCID 1（2 行）は置き換えない */
const replaced = write('replaced', {
  content: [
    '/P <</MCID 0>> BDC BT /F1 12 Tf 14 TL 72 720 Td (glyph one) Tj T* (glyph two) Tj ET EMC',
    '/P <</MCID 1>> BDC BT /F1 12 Tf 14 TL 72 600 Td (After top) Tj T* (After bottom) Tj ET EMC',
  ].join('\n'),
  elems: { p1: { role: 'P', actualText: 'REPL' }, p2: { role: 'P' } },
  mcids: ['p1', 'p2'],
});

const pageText = async (file: string, pages?: string): Promise<string> =>
  (await extractTextWithScope(file, pages)).pages.map((p) => p.text).join('\n');

describe('SPEC-READER-LINE-END-TEXT-001 read_text と search_text は、行の最後の項目の文字も返す', () => {
  it('SPEC-READER-LINE-END-TEXT-001 1 つの BT の中で行を変える 4 行の文書は、4 行すべてを返す', async () => {
    const expected = [
      'Alpha line one',
      'Bravo line two',
      'Charlie and Delta on line three',
      'Echo line four',
    ].join('\n');
    expect(await pageText(fourLines)).toBe(expected);
    expect(await pageText(fourLines, '1')).toBe(expected);
  });

  it('SPEC-READER-LINE-END-TEXT-001 行の最後にある語を検索できる', async () => {
    const bravo = await searchText(fourLines, 'Bravo');
    expect(bravo.matches).toHaveLength(1);
    const charlie = await searchText(fourLines, 'Charlie');
    expect(charlie.matches).toHaveLength(1);
    expect(charlie.matches[0].contextAfter).toBe(' and Delta on line three');
  });
});

describe('SPEC-READER-LINE-END-TEXT-002 extract_structured_text と extract_tables は、1 つの marked-content の中のすべての行を返す', () => {
  it('SPEC-READER-LINE-END-TEXT-002 3 行を 1 つの marked-content に持つ段落は、3 行の文字を空白でつないで返す', async () => {
    const result = await extractStructuredText(paragraph);
    expect(result.elements.map((e) => e.text)).toEqual([
      'Alpha line one Bravo line two Charlie three',
      'Second para',
    ]);
  });

  it('SPEC-READER-LINE-END-TEXT-002 2 行を 1 つの marked-content に持つセルは、2 行の文字を返す', async () => {
    const result = await extractTables(table);
    expect(result.tables).toHaveLength(1);
    const rows = result.tables[0].bodyRows.map((row) => row.cells.map((cell) => cell.text));
    expect(rows).toEqual([
      ['Cell one top Cell one bottom', 'Cell two'],
      ['Row two a', 'Row two b top Row two b bottom'],
    ]);
  });
});

describe('SPEC-READER-LINE-END-TEXT-003 includeBbox の矩形は、行の最後の項目も覆う', () => {
  it('SPEC-READER-LINE-END-TEXT-003 3 行の段落の矩形は、最初の行から最後の行までを覆う', async () => {
    const result = await extractStructuredText(paragraph, { includeBbox: true });
    const box = result.elements[0].boxes?.[0];
    expect(box?.basis).toBe('text-extent');
    expect(box?.rect.y2).toBeGreaterThan(720);
    expect(box?.rect.y1).toBeLessThan(692);
  });
});

describe('SPEC-READER-LINE-END-TEXT-004 /ActualText の置き換えの中の項目は、行の最後でも置き換えの文字だけを返す', () => {
  it('SPEC-READER-LINE-END-TEXT-004 2 行の内容を置き換える要素は、置き換えの文字だけを返す', async () => {
    for (const pages of [undefined, '1']) {
      expect(await pageText(replaced, pages)).toBe(
        ['REPL', 'After top', 'After bottom'].join('\n'),
      );
    }
  });
});
