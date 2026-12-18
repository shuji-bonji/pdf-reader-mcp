/**
 * 34 - 注釈フラグ（注釈辞書の F。ISO 32000-2 §12.5.3 Table 167）（#95）
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeAnnotations } from '../../src/services/pdfjs-service.js';
import type { AnnotationInfo } from '../../src/types.js';
import { annotationFlagsSpecimen } from './annotation-flags-specimens.js';

let specimen: string;

beforeAll(() => {
  specimen = join(mkdtempSync(join(tmpdir(), 'annotation-flags-')), 'annotation-flags.pdf');
  writeFileSync(specimen, annotationFlagsSpecimen());
});

const find = (list: AnnotationInfo[], subtype: string): AnnotationInfo => {
  const found = list.find((a) => a.subtype === subtype);
  if (!found) throw new Error(`${subtype} が無い: ${list.map((a) => a.subtype).join(', ')}`);
  return found;
};

describe('SPEC-READER-INSPECT-ANNOTATIONS-001 注釈フラグの値にかかわらず、ページの注釈をすべて返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-001 NoView の注釈も返して数える', async () => {
    const result = await analyzeAnnotations(specimen, '1');
    expect(result.totalAnnotations).toBe(4);
    expect(result.bySubtype.Circle).toBe(1);
    expect(result.byPage[1]).toBe(4);
    expect(result.annotations.some((a) => a.subtype === 'Circle')).toBe(true);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-001 Hidden の注釈も返して数える', async () => {
    const result = await analyzeAnnotations(specimen, '2');
    expect(result.totalAnnotations).toBe(1);
    expect(result.annotations[0].subtype).toBe('Line');
  });
});

describe('SPEC-READER-INSPECT-ANNOTATIONS-002 注釈ごとに注釈フラグを整数と名前の両方で返す', () => {
  it('SPEC-READER-INSPECT-ANNOTATIONS-002 Print と NoView が立った注釈', async () => {
    const result = await analyzeAnnotations(specimen, '1');
    const circle = find(result.annotations, 'Circle');
    expect(circle.annotationFlags).toBe(36);
    expect(circle.annotationFlagNames).toEqual(['Print', 'NoView']);
    // Popup（F 28 = Print + NoZoom + NoRotate）は 0.37.0 でも返っていた。名前の並びはビットの小さい順
    expect(find(result.annotations, 'Popup').annotationFlagNames).toEqual([
      'Print',
      'NoZoom',
      'NoRotate',
    ]);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-002 F の無い注釈', async () => {
    const result = await analyzeAnnotations(specimen, '1');
    const text = find(result.annotations, 'Text');
    expect(text.annotationFlags).toBe(0);
    expect(text.annotationFlagNames).toEqual([]);
  });

  it('SPEC-READER-INSPECT-ANNOTATIONS-002 Table 167 に無いビットは整数にだけ残す', async () => {
    const result = await analyzeAnnotations(specimen, '1');
    const square = find(result.annotations, 'Square');
    expect(square.annotationFlags).toBe(4100);
    expect(square.annotationFlagNames).toEqual(['Print']);
  });

  it('Hidden が立った注釈の名前', async () => {
    const result = await analyzeAnnotations(specimen, '2');
    expect(result.annotations[0].annotationFlags).toBe(6);
    expect(result.annotations[0].annotationFlagNames).toEqual(['Hidden', 'Print']);
  });
});
