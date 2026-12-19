/**
 * 38 - inspect_annotations の rect は注釈辞書の /Rect（ISO 32000-2 §12.5.2 Table 166）（#107）
 *
 * 0.40.0 までは pdfjs の rect をそのまま返していた。pdfjs は /AP の無い Text 注釈を 22×22 の
 * アイコンの大きさにし、/AP の無い Line 注釈を線の外接矩形にし、/Rect の無い注釈を [0, 0, 0, 0] にする。
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeAnnotations } from '../../src/services/pdfjs-service.js';
import type { AnnotationInfo } from '../../src/types.js';
import { annotationRectSpecimen } from './annotation-rect-specimens.js';

let specimen: string;
let page1: AnnotationInfo[];
let page2: AnnotationInfo[];

beforeAll(async () => {
  specimen = join(mkdtempSync(join(tmpdir(), 'annotation-rect-')), 'annotation-rect.pdf');
  writeFileSync(specimen, annotationRectSpecimen());
  const result = await analyzeAnnotations(specimen);
  page1 = result.annotations.filter((a) => a.page === 1);
  page2 = result.annotations.filter((a) => a.page === 2);
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-004 rect は注釈辞書の /Rect の値を、左下と右上の順に並べて返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-004 /AP の無い Text 注釈でもファイルの /Rect を返す', () => {
    expect(page1[0].subtype).toBe('Text');
    expect(page1[0].rect).toEqual([50, 300, 70, 320]);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-004 右上と左下の順で書かれた /Rect は並べ直す', () => {
    expect(page1[1].subtype).toBe('Square');
    expect(page1[1].rect).toEqual([100, 300, 200, 400]);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-004 /Rect の無い注釈は rect が null', () => {
    expect(page1).toHaveLength(7);
    expect(page1[2].subtype).toBe('Square');
    expect(page1[2].rect).toBeNull();
  });

  it('/AP の無い Line 注釈も、線から作った矩形ではなくファイルの /Rect を返す', () => {
    expect(page1[3].subtype).toBe('Line');
    expect(page1[3].rect).toEqual([100, 100, 300, 300]);
  });

  it('Ink と FreeText はファイルの /Rect のまま', () => {
    expect(page1[4].rect).toEqual([10, 10, 90, 90]);
    expect(page1[5].rect).toEqual([300, 500, 450, 550]);
  });

  it('数が 4 つでない /Rect は null', () => {
    expect(page1[6].rect).toBeNull();
  });

  it('/Annots に直接書かれた注釈と間接の注釈が混ざっても、それぞれの /Rect を返す', () => {
    expect(page2.map((a) => a.subtype)).toEqual(['Square', 'Text']);
    expect(page2[0].rect).toEqual([350, 20, 400, 50]);
    expect(page2[1].rect).toEqual([60, 60, 80, 80]);
  });

  it('pages で 1 ページだけ読んでも、そのページの /Rect を返す', async () => {
    const result = await analyzeAnnotations(specimen, '2');
    expect(result.annotations.map((a) => a.rect)).toEqual([
      [350, 20, 400, 50],
      [60, 60, 80, 80],
    ]);
  });
});
