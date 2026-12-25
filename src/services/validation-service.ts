/**
 * Validation & comparison service for Tier 3 tools.
 *
 * Provides structural comparison between two PDFs (`compare_structure`).
 * The PDF/UA tag and metadata checks (`validate_tagged` / `validate_metadata`)
 * were removed — pass/fail against a standard belongs to pdf-verify-mcp.
 */

import { basename } from 'node:path';
import type { StructureComparison, StructureDiffEntry } from '../types.js';
import { PdfReaderError } from '../utils/error-handler.js';
import { formatFileSize } from '../utils/formatter.js';
import { analyzeFonts } from './font-service.js';
import { getMetadata } from './pdfjs-service.js';
import { half } from './reading-scope.js';
import { type FileNotes, fileNotesOf } from './recover-service.js';
import { analyzeStructure } from './structure-service.js';

// ─── compare_structure ───────────────────────────────────

/**
 * Compare the structure of two PDF documents.
 *
 * Compares:
 * - Page count
 * - PDF version
 * - Encryption status
 * - Tagged status
 * - Total objects
 * - Stream count
 * - Page dimensions (first page)
 * - Fonts used (set difference)
 */
export async function compareStructure(
  filePath1: string,
  filePath2: string,
): Promise<StructureComparison> {
  // 2 つのファイルを並行に読む。
  // 🔴 6 本を 1 つの Promise.all に入れると、どちらのファイルが読めなかったのかが
  // 出力に残らない。ファイル単位でまとめ、失敗したときに名指しできるようにする。
  const [a, b] = await Promise.all([
    half(async () => {
      const [structure, fonts, metadata] = await Promise.all([
        analyzeStructure(filePath1),
        analyzeFonts(filePath1),
        getMetadata(filePath1),
      ]);
      return { structure, fonts, metadata };
    }),
    half(async () => {
      const [structure, fonts, metadata] = await Promise.all([
        analyzeStructure(filePath2),
        analyzeFonts(filePath2),
        getMetadata(filePath2),
      ]);
      return { structure, fonts, metadata };
    }),
  ]);

  // 比べるには 2 つとも要る。片方でも読めなければ答えは出せないが、
  // **どちらが読めなかったか**は言える。0.13.0 まではそれが出力に残らなかった。
  if (!a.ok || !b.ok) {
    const parts: string[] = [];
    if (!a.ok) parts.push(`filePath1 (${filePath1}): ${a.outcome.code}: ${a.outcome.reason}`);
    if (!b.ok) parts.push(`filePath2 (${filePath2}): ${b.outcome.code}: ${b.outcome.reason}`);
    // 最上位の code と hint は、先に名指しした（filePath1 を優先する）ほうのもの。
    // hint は英語で書く（SPEC-READER-COMMON-ERRORS-005）。読めなかった理由の hint
    // （INVALID_PDF なら「文書についての所見」）をそのまま後ろに続ける。
    const failed = !a.ok ? a : !b.ok ? b : undefined;
    const which =
      !a.ok && !b.ok
        ? 'Neither file could be read.'
        : `Only ${!a.ok ? 'filePath1' : 'filePath2'} could not be read; the other file was read.`;
    // next_actions と detail も、名指ししたほうのエラーのものを引き継ぐ。
    // 🔴 0.42.0・0.43.0 では引き継いでおらず、FILE_TOO_LARGE なのに allow_large_file・
    //    raise_size_limit の手が無く、detail が `cause: PdfReaderError(INVALID_PDF)` だけに
    //    なっていた（SPEC-READER-COMMON-ERRORS-015・016 に反する）
    const failedError = !a.ok ? a.error : !b.ok ? b.error : undefined;
    throw new PdfReaderError(
      `The comparison needs both files. ${parts.join(' / ')}`,
      'INVALID_PDF',
      failed?.outcome.hint ? `${which} ${failed.outcome.hint}` : which,
      failed?.outcome.code ?? 'INVALID_PDF',
      failedError?.next_actions,
      failedError?.detail,
    );
  }

  const struct1 = a.value.structure;
  const struct2 = b.value.structure;
  const fonts1 = a.value.fonts;
  const fonts2 = b.value.fonts;
  const meta1 = a.value.metadata;
  const meta2 = b.value.metadata;

  const diffs: StructureDiffEntry[] = [];

  // Page count
  addDiff(
    diffs,
    'Page Count',
    String(struct1.pageTree.totalPages),
    String(struct2.pageTree.totalPages),
  );

  // PDF version
  addDiff(diffs, 'PDF Version', struct1.pdfVersion ?? 'Unknown', struct2.pdfVersion ?? 'Unknown');

  // Encrypted
  addDiff(diffs, 'Encrypted', String(struct1.isEncrypted), String(struct2.isEncrypted));

  // Tagged
  addDiff(diffs, 'Tagged', String(meta1.isTagged), String(meta2.isTagged));

  // Total objects
  addDiff(
    diffs,
    'Total Objects',
    String(struct1.objectStats.totalObjects),
    String(struct2.objectStats.totalObjects),
  );

  // Stream count
  addDiff(
    diffs,
    'Stream Count',
    String(struct1.objectStats.streamCount),
    String(struct2.objectStats.streamCount),
  );

  // First page dimensions
  const dim1 = struct1.pageTree.mediaBoxSamples[0];
  const dim2 = struct2.pageTree.mediaBoxSamples[0];
  addDiff(
    diffs,
    'Page 1 Dimensions (pt)',
    dim1 ? `${dim1.width} x ${dim1.height}` : 'N/A',
    dim2 ? `${dim2.width} x ${dim2.height}` : 'N/A',
  );

  // File size
  addDiff(diffs, 'File Size', formatFileSize(meta1.fileSize), formatFileSize(meta2.fileSize));

  // Catalog entry count
  addDiff(diffs, 'Catalog Entries', String(struct1.catalog.length), String(struct2.catalog.length));

  // Signatures
  addDiff(diffs, 'Has Signatures', String(meta1.hasSignatures), String(meta2.hasSignatures));

  // Font comparison
  const fontNames1 = new Set(fonts1.fontMap.keys());
  const fontNames2 = new Set(fonts2.fontMap.keys());
  const onlyInFile1 = [...fontNames1].filter((f) => !fontNames2.has(f));
  const onlyInFile2 = [...fontNames2].filter((f) => !fontNames1.has(f));
  const inBoth = [...fontNames1].filter((f) => fontNames2.has(f));

  addDiff(diffs, 'Total Fonts', String(fontNames1.size), String(fontNames2.size));

  // Summary
  const matchCount = diffs.filter((d) => d.status === 'match').length;
  const diffCount = diffs.filter((d) => d.status === 'differ').length;
  const summary =
    diffCount === 0
      ? `All ${matchCount} properties match between the two PDFs.`
      : `${diffCount} difference(s) found out of ${diffs.length} properties compared.`;

  // SPEC-READER-COMMON-ERRORS-021: 最後の %%EOF の後ろにバイトがあるファイルは、読んだのが
  // その前の版である。比べた値は変えず、当たるファイルの分だけを scope に書く。
  // SPEC-READER-COMMON-ERRORS-024: 相互参照表を作り直して読んだファイルも、同じ置き場に書く。
  const [notes1, notes2] = await Promise.all([fileNotesOf(filePath1), fileNotesOf(filePath2)]);
  const applies = (notes: FileNotes) => Object.keys(notes).length > 0;
  const scope: StructureComparison['scope'] =
    applies(notes1) || applies(notes2)
      ? {
          ...(applies(notes1) ? { file1: notes1 } : {}),
          ...(applies(notes2) ? { file2: notes2 } : {}),
        }
      : undefined;

  return {
    file1: basename(filePath1),
    file2: basename(filePath2),
    ...(scope ? { scope } : {}),
    diffs,
    fontComparison: { onlyInFile1, onlyInFile2, inBoth },
    summary,
  };
}

// ─── Internal helpers ────────────────────────────────────

function addDiff(diffs: StructureDiffEntry[], property: string, val1: string, val2: string): void {
  diffs.push({
    property,
    file1Value: val1,
    file2Value: val2,
    status: val1 === val2 ? 'match' : 'differ',
  });
}
