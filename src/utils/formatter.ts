/**
 * Response formatting utilities for Markdown and JSON output.
 */

import { formatScopeLines } from '../services/reading-scope.js';
import { describeExtractability } from '../services/text-extractability-service.js';
import type {
  ActionInfo,
  AnnotationsAnalysis,
  CatalogInventory,
  DocumentMetadataField,
  ExtractedTable,
  FontsAnalysis,
  FormAnalysis,
  FormFieldValue,
  NamedDestinationResolution,
  ObjectLocationResult,
  PageExtractability,
  PageText,
  PdfMetadata,
  PdfSummary,
  SearchResult,
  SignaturesAnalysis,
  StructParentsReport,
  StructureAnalysis,
  StructureComparison,
  StructuredTextResult,
  TablesExtractionResult,
  TagNode,
  TagsAnalysis,
} from '../types.js';

/**
 * Format metadata as Markdown.
 */
export function formatMetadataMarkdown(meta: PdfMetadata): string {
  const lines: string[] = ['# PDF Metadata', ''];

  // 文書レベルの 8 項目には出どころを添える（#42）。
  const documentFields: [string, DocumentMetadataField][] = [
    ['Title', 'title'],
    ['Author', 'author'],
    ['Subject', 'subject'],
    ['Keywords', 'keywords'],
    ['Creator', 'creator'],
    ['Producer', 'producer'],
    ['Creation Date', 'creationDate'],
    ['Modification Date', 'modificationDate'],
  ];
  const sourceLabel = { info: 'document information dictionary', xmp: 'XMP metadata stream' };
  for (const [label, field] of documentFields) {
    const value = meta[field];
    const source = meta.metadataSources?.[field];
    if (value !== null && value !== undefined) {
      lines.push(`- **${label}**: ${value}${source ? ` _(from the ${sourceLabel[source]})_` : ''}`);
    }
  }

  const fields: [string, string | number | boolean | null][] = [
    ['Page Count', meta.pageCount],
    ['PDF Version', meta.pdfVersion],
    ['Linearized', meta.isLinearized],
    ['Encrypted', meta.isEncrypted],
    ['Tagged', meta.isTagged],
    ['Has Signatures', meta.hasSignatures],
    ['File Size', formatFileSize(meta.fileSize)],
  ];

  for (const [label, value] of fields) {
    if (value !== null && value !== undefined) {
      const displayValue = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
      lines.push(`- **${label}**: ${displayValue}`);
    }
  }

  if (meta.xmpMetadata) {
    const x = meta.xmpMetadata;
    lines.push(
      `- **XMP Metadata Stream**: ${x.status === 'read' ? 'read' : x.status === 'absent' ? 'absent' : `could not be read — ${x.reason}`}`,
    );
  }

  if (meta.metadataConflicts && meta.metadataConflicts.length > 0) {
    lines.push(
      '',
      '## Values that differ between the two sources',
      '',
      '| Field | Document information dictionary | XMP metadata stream |',
      '|---|---|---|',
    );
    for (const c of meta.metadataConflicts) {
      lines.push(`| ${c.field} | ${escapeTableCell(c.info)} | ${escapeTableCell(c.xmp)} |`);
    }
  }

  return lines.join('\n');
}

/**
 * Format page texts as Markdown.
 */
export function formatPageTextsMarkdown(pages: PageText[]): string {
  const lines: string[] = [];

  for (const page of pages) {
    lines.push(`## Page ${page.page}`, '');
    // #21: the state goes next to the text it qualifies. A page whose text is
    // partly or wholly missing must not read as a complete page that happens to
    // be short.
    const state = page.extractability?.state;
    if (state && state !== 'extracted') {
      lines.push(`> ${describeExtractability(page.extractability as PageExtractability)}`, '');
    }
    // 🔴 text が null のときに空行を出すと「文字の無いページ」に見える。
    // 取り出せなかったことは、取り出せて 0 字だったことと別なので、そう書く。
    lines.push(
      page.text === null
        ? '> The text of this page was not extracted — see "Scope of this reading" above.'
        : page.text,
      '',
    );
  }

  return lines.join('\n');
}

/**
 * Format search results as Markdown.
 */
export function formatSearchResultMarkdown(result: SearchResult): string {
  const lines: string[] = [
    `# Search Results: "${result.query}"`,
    '',
    // 🔴 探せなかったことを「0 件」と書かない。0 件は「探して無かった」である。
    result.totalMatches === null
      ? 'The document could not be searched — see "Scope of this reading" below.'
      : `Found **${result.totalMatches}** match${result.totalMatches !== 1 ? 'es' : ''}`,
    '',
  ];

  for (const match of result.matches ?? []) {
    lines.push(
      `### Page ${match.page}`,
      '',
      `> ...${match.contextBefore}**${match.text}**${match.contextAfter}...`,
      '',
    );
  }

  if (result.truncated) {
    lines.push('---', '⚠️ Results truncated. Use page range parameters to narrow the search.');
  }

  // #21: a hit count of zero over pages whose text does not convert to Unicode
  // is not the same claim as "the document does not contain this".
  if (result.unsearchablePages && result.unsearchablePages.length > 0) {
    lines.push('', '## Pages this search could not read', '');
    for (const page of result.unsearchablePages) {
      lines.push(`- Page ${page.page}: ${describeExtractability(page)}`);
    }
  }

  if (result.note) {
    lines.push('', '## Note', '', `> ${result.note}`);
  }

  return lines.join('\n');
}

/**
 * Format summary as Markdown.
 */
export function formatSummaryMarkdown(summary: PdfSummary): string {
  const meta = summary.metadata;
  // 🔴 読まなかった項目に "No" や 0 を書かない。観測した答えと区別が付かなくなる。
  const NOT_READ = 'not read — see scope';
  const yesNo = (v: boolean | null | undefined) => (v == null ? NOT_READ : v ? 'Yes' : 'No');
  const lines: string[] = [
    `# PDF Summary`,
    '',
    `| Property | Value |`,
    `|---|---|`,
    `| Pages | ${meta ? meta.pageCount : NOT_READ} |`,
    `| PDF Version | ${meta ? (meta.pdfVersion ?? 'Unknown') : NOT_READ} |`,
    `| File Size | ${meta ? formatFileSize(meta.fileSize) : NOT_READ} |`,
    `| Tagged | ${yesNo(meta?.isTagged)} |`,
    `| Encrypted | ${yesNo(meta?.isEncrypted)} |`,
    `| Signatures | ${yesNo(meta?.hasSignatures)} |`,
    `| Has Text | ${yesNo(summary.hasText)} |`,
    `| Text extractability | ${summary.textExtractability ?? NOT_READ} |`,
    `| Images | ${summary.imageCount ?? NOT_READ} |`,
  ];

  if (meta?.title) lines.push(`| Title | ${meta.title} |`);
  if (meta?.author) lines.push(`| Author | ${meta.author} |`);

  // #29: what the XMP packet declares — as written. "not declared" is an observation
  // (the packet was read and has no such block); NOT_READ means the packet was not read.
  const d = summary.declaredConformance;
  const declared = (label: string, text: string | null) =>
    `| Declared ${label} (XMP) | ${d === null ? NOT_READ : (text ?? 'not declared')} |`;
  lines.push(
    declared(
      'PDF/A',
      d?.pdfaid ? `part ${d.pdfaid.part ?? '?'}${d.pdfaid.conformance ?? ''}` : null,
    ),
    declared('PDF/UA', d?.pdfuaid ? `part ${d.pdfuaid.part ?? '?'}` : null),
    declared(
      'TDM reservation',
      d?.tdm
        ? `reservation ${d.tdm.reservation ?? '?'}${d.tdm.policy ? `, policy ${d.tdm.policy}` : ''}`
        : null,
    ),
  );

  // #21: `Has Text` alone cannot say why text is absent. Name the pages that
  // are not `extracted` so the caller can go straight to them instead of
  // inferring from an empty preview.
  if (summary.unreadablePages && summary.unreadablePages.length > 0) {
    lines.push('', '## Pages that are not fully extractable', '');
    for (const page of summary.unreadablePages) {
      lines.push(`- Page ${page.page}: ${describeExtractability(page)}`);
    }
  }

  if (summary.textPreview) {
    lines.push('', '## Text Preview (first page)', '', summary.textPreview);
  }

  // #24: each suggestion names the observation it follows from, so the reader
  // can check the premise rather than trust the advice.
  if (summary.next.length > 0) {
    lines.push('', '## Next', '');
    for (const suggestion of summary.next) {
      lines.push(`- ${suggestion}`);
    }
  }

  return lines.join('\n');
}

// ─── Tier 2: Structure analysis formatters ───────────────

/**
 * Format structure analysis as Markdown.
 */
export function formatStructureMarkdown(analysis: StructureAnalysis): string {
  const lines: string[] = ['# PDF Structure Analysis', ''];

  // Catalog
  lines.push('## Catalog Entries', '');
  lines.push('| Key | Type | Value |', '|---|---|---|');
  for (const entry of analysis.catalog) {
    lines.push(`| ${entry.key} | ${entry.type} | ${entry.value} |`);
  }

  // Page tree
  lines.push('', '## Page Tree', '');
  lines.push(
    `- **Total Pages**: ${analysis.pageTree.totalPages ?? 'not counted (the page tree could not be walked)'}`,
  );
  if (analysis.pageTree.mediaBoxSamples.length > 0) {
    lines.push('- **MediaBox Samples**:');
    for (const s of analysis.pageTree.mediaBoxSamples) {
      lines.push(`  - Page ${s.page}: ${s.width} × ${s.height} pt`);
    }
  }

  // Object stats
  lines.push('', '## Object Statistics', '');
  lines.push(`- **Total Objects**: ${analysis.objectStats.totalObjects}`);
  lines.push(`- **Streams**: ${analysis.objectStats.streamCount}`);
  // 読めなかった分は総数に混ぜない。混ぜると「何個あるか」の答えが
  // 「何個読めたか」と区別できなくなる。0 のときも行を出す —— JSON は常に
  // 欄を持つし、「欠けたときだけ現れる行」は読み飛ばされる
  // (SPEC-READER-INSPECT-STRUCTURE-009)。
  lines.push(`- **Unreadable**: ${analysis.objectStats.unreadable}`);
  lines.push('- **By COS type** (ISO 32000-2 §7.3):');
  for (const [type, count] of Object.entries(analysis.objectStats.byType)) {
    lines.push(`  - ${type}: ${count}`);
  }
  const byDocType = Object.entries(analysis.objectStats.byDocType);
  if (byDocType.length > 0) {
    lines.push('- **By /Type**:');
    for (const [type, count] of byDocType) {
      lines.push(`  - /${type}: ${count}`);
    }
  }

  // Flags
  lines.push('', '## Properties', '');
  lines.push(`- **Encrypted**: ${analysis.isEncrypted ? 'Yes' : 'No'}`);
  if (analysis.pdfVersion) {
    lines.push(`- **Catalog Version**: ${analysis.pdfVersion}`);
  }

  if (analysis.note) {
    lines.push('', '## Note', '', `> ${analysis.note}`);
  }

  return lines.join('\n');
}

/**
 * Format tags analysis as Markdown.
 */
export function formatTagsMarkdown(analysis: TagsAnalysis): string {
  const lines: string[] = ['# Tagged PDF Analysis', ''];
  // SPEC-READER-INSPECT-TAGS-004（#85）: 読めたときにも出す（formatScopeLines の 🔴）
  if (analysis.scope) {
    lines.push(...formatScopeLines([['Structure tree', analysis.scope.structureTree]]), '');
  }

  if (analysis.isTagged === null) {
    // 🔴 「Tagged: No」と書かない。読めなかっただけである（#39）。
    lines.push(
      '- **Tagged**: not read',
      '',
      `> ${analysis.note ?? 'The structure tree could not be read.'}`,
    );
    return lines.join('\n');
  }

  lines.push(`- **Tagged**: ${analysis.isTagged ? 'Yes' : 'No'}`);
  // 行き先は先頭の近くに置く。大きな文書では本文が上限で切られる（SPEC-READER-INSPECT-TAGS-003）
  for (const line of analysis.next ?? []) lines.push(`- **Next**: ${line}`);

  if (!analysis.isTagged || !analysis.rootTag || analysis.roleCounts === null) {
    lines.push('', 'This PDF is not tagged. No structure tree available.');
    return lines.join('\n');
  }

  lines.push(`- **Total Elements**: ${analysis.totalElements}`);
  lines.push(`- **Max Depth**: ${analysis.maxDepth}`);

  // Role counts
  lines.push('', '## Role Distribution', '');
  lines.push('| Role | Count |', '|---|---|');
  const sortedRoles = Object.entries(analysis.roleCounts).sort(([, a], [, b]) => b - a);
  for (const [role, count] of sortedRoles) {
    lines.push(`| ${role} | ${count} |`);
  }

  // Tag tree (limited depth for readability)
  lines.push('', '## Structure Tree', '');
  renderTagTree(analysis.rootTag, lines, 0, 4);

  return lines.join('\n');
}

/** Format the `inspect_struct_parents` report as markdown. Counts only — no verdict words. */
export function formatStructParentsMarkdown(report: StructParentsReport): string {
  const lines: string[] = ['# Structural Parent Tree', ''];
  if (report.structTreeRoot === null) {
    lines.push('- **Structure tree root**: not read', '', `> ${report.note ?? ''}`);
    return lines.join('\n');
  }
  if (report.structTreeRoot === false) {
    lines.push('- **Structure tree root**: none', '', `> ${report.note ?? ''}`);
    return lines.join('\n');
  }
  const outcome = report.scope.structParents;
  if (outcome.status === 'failed') {
    lines.push('- **Structure tree root**: present', '- **Counts**: not counted');
    if (outcome.missingObjects?.length) {
      lines.push(`- **Objects not in the file**: ${outcome.missingObjects.join(', ')}`);
    }
    lines.push('', `> ${report.note ?? outcome.reason}`);
    return lines.join('\n');
  }
  const tree = report.parentTree;
  const holders = report.holders;
  lines.push('- **Structure tree root**: present');
  lines.push(`- **/ParentTree**: ${tree.present ? 'present' : 'none'}`);
  lines.push(
    `- **Entries**: ${tree.entries} (keys ${tree.leastKey ?? '—'} to ${tree.greatestKey ?? '—'})`,
  );
  lines.push(`- **Nodes**: ${tree.nodes} (${tree.leaves} leaves, depth ${tree.depth})`);
  lines.push(`- **/ParentTreeNextKey**: ${tree.nextKey ?? 'absent'}`);
  lines.push(`- **Recorded departures from the number-tree rules**: ${tree.anomalies?.total ?? 0}`);
  lines.push('', '## Objects carrying a key', '');
  lines.push('| Kind | With a key | Key not in the parent tree |', '|---|---|---|');
  lines.push(
    `| Pages (StructParents) | ${holders.pages.withStructParents} | ${holders.pages.keyNotInParentTree} |`,
  );
  lines.push(
    `| Annotations (StructParent) | ${holders.annotations.withStructParent} | ${holders.annotations.keyNotInParentTree} |`,
  );
  lines.push(
    `| XObjects (${holders.xobjects.walked} walked) | ${(holders.xobjects.withStructParents ?? 0) + (holders.xobjects.withStructParent ?? 0)} | ${holders.xobjects.keyNotInParentTree} |`,
  );
  lines.push('');
  lines.push(`- **Keys held by more than one object**: ${report.keysHeldByMoreThanOneObject}`);
  lines.push(`- **Objects with both StructParent and StructParents**: ${holders.withBothEntries}`);
  if (report.examples.length > 0) {
    lines.push('', '## Examples of keys not in the parent tree', '');
    lines.push('| Kind | Page | Object | Key |', '|---|---|---|---|');
    for (const example of report.examples) {
      lines.push(
        `| ${example.kind} | ${example.page} | ${example.objectNumber ?? '(direct)'} | ${example.key} |`,
      );
    }
  }
  for (const anomaly of tree.anomalies?.items ?? []) {
    lines.push(`- ${anomaly.kind} (object ${anomaly.objectNumber ?? '—'}): ${anomaly.message}`);
  }
  lines.push('', '## Scope', '');
  lines.push(`- **Walked**: ${report.scope.walked.join('; ')} (${report.scope.pagesWalked} pages)`);
  lines.push(`- **Not walked**: ${report.scope.notWalked.join('; ')}`);
  if (report.note) lines.push('', `> ${report.note}`);
  return lines.join('\n');
}

/**
 * Escape a table cell for GitHub-flavoured Markdown (#16).
 *
 * Same treatment as extract_tables' cells: `|` would end the cell, and a raw
 * newline would end the row. Applied at FORMAT time only — the JSON output
 * carries the raw text.
 */
function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

/**
 * Render a page-number list compactly (#17).
 *
 * Consecutive runs collapse to `start–end`; gaps are comma-separated:
 * `[1,2,3]` → `"1–3"`, `[1,2,3,7,9,10]` → `"1–3, 7, 9–10"`.
 *
 * Without this, an element spanning a whole document (`Document` in a
 * 1000-page PDF) renders every page number and bloats the response by tens
 * of kilobytes. A side benefit: pages absent from the structure tree show up
 * as visible gaps. Display only — JSON keeps the full array.
 */
export function formatPageList(pages: number[]): string {
  if (pages.length === 0) return '';
  const parts: string[] = [];
  let runStart = pages[0];
  let prev = pages[0];
  const flush = (): void => {
    parts.push(runStart === prev ? `${runStart}` : `${runStart}–${prev}`);
  };
  for (const p of pages.slice(1)) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    flush();
    runStart = p;
    prev = p;
  }
  flush();
  return parts.join(', ');
}

/**
 * Format structured text as Markdown.
 *
 * Rendered as an indented outline, which is what flat + `depth` already is —
 * the indentation *is* the tree.
 */
export function formatStructuredTextMarkdown(result: StructuredTextResult): string {
  const lines: string[] = ['# Structured Text', ''];

  // 🔴 読めなかったことを「タグが無い」と書かない。No は観測した答えである。
  if (result.isTagged === null) {
    lines.push('- **Tagged**: not observed — the structure tree could not be read');
    lines.push('', 'See "Scope of this reading" above for why.');
    return lines.join('\n');
  }

  lines.push(`- **Tagged**: ${result.isTagged ? 'Yes' : 'No'}`);
  if (result.lang) lines.push(`- **Language**: ${result.lang}`);

  if (!result.isTagged) {
    lines.push('', result.note ?? 'This PDF is not tagged.');
    return lines.join('\n');
  }

  lines.push(`- **Elements**: ${(result.elements ?? []).length}`);
  lines.push('', '## Logical Content Order', '');

  for (const element of result.elements ?? []) {
    const indent = '  '.repeat(element.depth);
    const parts: string[] = [`${indent}- **${element.role}**`];

    if (element.pages.length > 1) parts.push(`(pages ${formatPageList(element.pages)})`);
    else if (element.pages.length === 1) parts.push(`(page ${element.pages[0]})`);

    if (element.label) parts.push(`\`${element.label}\``);
    if (element.lang) parts.push(`[lang=${element.lang}]`);
    if (element.text) parts.push(`— ${element.text}`);
    if (element.alt) parts.push(`— *alt:* ${element.alt}`);

    lines.push(parts.join(' '));

    // The basis is printed with every rectangle, never once in a legend: a
    // measured text extent and a declared /BBox are different kinds of claim,
    // and a reader who skims must not carry one over onto the other.
    for (const box of element.boxes ?? []) {
      const { x1, y1, x2, y2 } = box.rect;
      const rect = [x1, y1, x2, y2].map((v) => v.toFixed(1)).join(', ');
      lines.push(`${indent}  - *bbox* p${box.page} \`(${rect})\` — ${box.basis}`);
    }
    if (element.boxNote) {
      // "none" only when there really is none. An element can have a rectangle
      // AND a caveat about it — a declared /BBox that contradicts its own text
      // is exactly that case, and printing "none" over a rectangle that was
      // just printed would contradict the line above.
      const lead = element.boxes && element.boxes.length > 0 ? '*bbox:*' : '*bbox:* none —';
      lines.push(`${indent}  - ${lead} ${element.boxNote}`);
    }

    if (element.rows) {
      lines.push('');
      for (const [rowIndex, row] of element.rows.entries()) {
        lines.push(`${indent}  | ${row.map((c) => escapeMarkdownCell(c.text)).join(' | ')} |`);
        if (rowIndex === 0 && row.some((c) => c.isHeader)) {
          lines.push(`${indent}  |${row.map(() => '---').join('|')}|`);
        }
      }
      lines.push('');
    }
  }

  if (result.bboxNotes && result.bboxNotes.length > 0) {
    lines.push('', '## What the rectangles mean', '');
    for (const note of result.bboxNotes) lines.push(`- ${note}`);
  }

  return lines.join('\n');
}

/**
 * Format fonts analysis as Markdown.
 */
export function formatFontsMarkdown(analysis: FontsAnalysis): string {
  const lines: string[] = ['# Font Analysis', ''];

  // 🔴 数えられなかったときは数を書かない（SPEC-READER-INSPECT-FONTS-001）
  if (analysis.fonts === null) {
    lines.push('- **Total Fonts**: not counted (the page tree could not be walked)');
    if (analysis.note) lines.push('', '## Note', '', `> ${analysis.note}`);
    return lines.join('\n');
  }

  lines.push(`- **Total Fonts**: ${analysis.totalFontCount}`);
  lines.push(`- **Embedded**: ${analysis.embeddedCount}`);
  lines.push(`- **Subset**: ${analysis.subsetCount}`);
  lines.push(`- **Pages Scanned**: ${analysis.pagesScanned}`);

  if (analysis.fonts.length === 0) {
    lines.push('', 'No fonts found in this document.');
    if (analysis.note) {
      lines.push('', '## Note', '', `> ${analysis.note}`);
    }
    return lines.join('\n');
  }

  lines.push('', '## Font Details', '');
  lines.push('| Name | Type | Encoding | Embedded | Subset | Pages |', '|---|---|---|---|---|---|');
  for (const f of analysis.fonts) {
    const pages =
      f.pagesUsed.length > 5 ? `${f.pagesUsed.slice(0, 5).join(',')}...` : f.pagesUsed.join(',');
    lines.push(
      `| ${f.name} | ${f.type} | ${f.encoding ?? '-'} | ${f.isEmbedded ? 'Yes' : 'No'} | ${f.isSubset ? 'Yes' : 'No'} | ${pages} |`,
    );
  }

  if (analysis.note) {
    lines.push('', '## Note', '', `> ${analysis.note}`);
  }

  return lines.join('\n');
}

/**
 * Format annotations analysis as Markdown.
 */
export function formatAnnotationsMarkdown(analysis: AnnotationsAnalysis): string {
  const lines: string[] = ['# Annotation Analysis', ''];
  // SPEC-READER-INSPECT-ANNOTATIONS-003（#85）
  if (analysis.scope) {
    lines.push(
      ...formatScopeLines([['Annotations', analysis.scope.annotations]]),
      `- Pages read: ${analysis.scope.pagesRead}`,
      '',
    );
  }

  lines.push(`- **Total Annotations**: ${analysis.totalAnnotations}`);
  lines.push(`- **Has Links**: ${analysis.hasLinks ? 'Yes' : 'No'}`);
  lines.push(`- **Has Forms**: ${analysis.hasForms ? 'Yes' : 'No'}`);
  lines.push(`- **Has Markup**: ${analysis.hasMarkup ? 'Yes' : 'No'}`);

  if (analysis.totalAnnotations === 0) {
    lines.push('', 'No annotations found in the specified pages.');
    return lines.join('\n');
  }

  // By subtype
  lines.push('', '## By Type', '');
  lines.push('| Subtype | Count |', '|---|---|');
  const sortedTypes = Object.entries(analysis.bySubtype).sort(([, a], [, b]) => b - a);
  for (const [subtype, count] of sortedTypes) {
    lines.push(`| ${subtype} | ${count} |`);
  }

  // By page
  lines.push('', '## By Page', '');
  lines.push('| Page | Count |', '|---|---|');
  const sortedPages = Object.entries(analysis.byPage)
    .map(([p, c]) => [Number(p), c] as [number, number])
    .sort(([a], [b]) => a - b);
  for (const [page, count] of sortedPages) {
    lines.push(`| ${page} | ${count} |`);
  }

  // 外観の状態を持つ注釈（/AS か、N がサブ辞書の /AP。§12.5.5・Table 166。SPEC-READER-INSPECT-ANNOTATIONS-005〜006）。
  // 合っているかは書かない（pdf-verify-mcp#48）
  const withStates = analysis.annotations.filter(
    (a) => a.appearanceState !== null || (a.appearance?.states ?? null) !== null,
  );
  if (withStates.length > 0) {
    lines.push('', '## Appearance States (/AS and /AP /N)', '');
    lines.push('| Page | Subtype | /AS | /N states | N / R / D |', '|---|---|---|---|---|');
    for (const a of withStates) {
      const ap = a.appearance;
      lines.push(
        `| ${a.page} | ${a.subtype} | ${a.appearanceState ?? '-'} | ${ap?.states?.join(', ') ?? '-'} | ${ap ? `${ap.normal} / ${ap.rollover} / ${ap.down}` : 'no /AP'} |`,
      );
    }
  }

  // 画面に描かない指示のある注釈（注釈フラグの Invisible・Hidden・NoView。§12.5.3 Table 167）。
  // Print と NoView が立った注釈は、画面に出ずに印刷される（#95）
  const notShown = analysis.annotations.filter((a) =>
    a.annotationFlagNames.some((n) => n === 'Invisible' || n === 'Hidden' || n === 'NoView'),
  );
  if (notShown.length > 0) {
    lines.push('', '## Not Shown on Screen (annotation flags)', '');
    lines.push('| Page | Subtype | Annotation flags |', '|---|---|---|');
    for (const a of notShown) {
      lines.push(
        `| ${a.page} | ${a.subtype} | ${a.annotationFlagNames.join(', ')} (${a.annotationFlags}) |`,
      );
    }
  }

  return lines.join('\n');
}

/**
 * Format signatures analysis as Markdown.
 */
/** inspect_form（SPEC-READER-INSPECT-FORM-001〜006） */
export function formatFormMarkdown(analysis: FormAnalysis): string {
  const lines: string[] = ['# Form Fields', ''];
  // 🔴 探せなかったときは数を書かない（005）
  if (analysis.totalFields === null || analysis.fields === null) {
    lines.push('- **Total Fields**: not counted (the form field tree could not be read)');
    if (analysis.note) lines.push('', `> ${analysis.note}`);
    return lines.join('\n');
  }
  lines.push(`- **Total Fields**: ${analysis.totalFields}`);
  lines.push(`- **XFA**: ${analysis.hasXfa ? 'Yes' : 'No'}`);
  lines.push(`- **NeedAppearances**: ${analysis.needAppearances ? 'Yes' : 'No'}`);
  if (analysis.totalFields === 0) {
    lines.push('', 'No form fields found in this document.');
  } else {
    lines.push(
      '',
      '| Name | Kind | Value | Default | Options | Flags | Widgets (page / object / AS) |',
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const f of analysis.fields) {
      const flags = f.flags
        ? Object.entries(f.flags)
            .filter(([, on]) => on)
            .map(([k]) => k)
            .join(', ')
        : '';
      const widgets = (f.widgets ?? [])
        .map((w) => `${w.page ?? '-'} / ${w.objectNumber ?? '-'} / ${w.appearanceState ?? '-'}`)
        .join('; ');
      lines.push(
        `| ${cell(f.name)} | ${f.kind} | ${cell(formValue(f.value))} | ${cell(formValue(f.defaultValue))} | ` +
          `${cell((f.options ?? []).join(', '))} | ${flags} | ${widgets} |`,
      );
    }
  }
  if (analysis.note) lines.push('', `> ${analysis.note}`);
  return lines.join('\n');
}

function formValue(value: FormFieldValue | undefined): string {
  if (value === undefined) return '';
  if (value === null) return '(none)';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function formatSignaturesMarkdown(analysis: SignaturesAnalysis): string {
  const lines: string[] = ['# Digital Signature Analysis', ''];

  // 🔴 探しきれなかったときは数を書かない（SPEC-READER-INSPECT-SIGNATURES-004）
  if (analysis.totalFields === null || analysis.fields === null) {
    lines.push(
      '- **Total Signature Fields**: not counted (the field tree could not be read in full)',
    );
    lines.push('', `> ${analysis.note}`);
    return lines.join('\n');
  }

  lines.push(`- **Total Signature Fields**: ${analysis.totalFields}`);
  lines.push(`- **Signed**: ${analysis.signedCount}`);
  lines.push(`- **Unsigned**: ${analysis.unsignedCount}`);

  const outside = analysis.signaturesOutsideForm ?? [];
  if (outside.length > 0) {
    lines.push(`- **Signature Widgets Outside the Form**: ${outside.length}`);
  }

  if (analysis.totalFields === 0) {
    lines.push(
      '',
      outside.length === 0
        ? 'No signature fields found in this document.'
        : 'No signature fields found in the interactive form of this document.',
    );
    pushOutsideForm(lines, outside);
    lines.push('', `> ${analysis.note}`);
    return lines.join('\n');
  }

  lines.push('', '## Signature Fields', '');
  for (const field of analysis.fields) {
    lines.push(`### ${field.fieldName}`, '');
    lines.push(`- **Signed**: ${field.isSigned ? 'Yes' : 'No'}`);
    if (field.signerName) lines.push(`- **Signer**: ${field.signerName}`);
    if (field.reason) lines.push(`- **Reason**: ${field.reason}`);
    if (field.location) lines.push(`- **Location**: ${field.location}`);
    if (field.signingTime) lines.push(`- **Signing Time**: ${field.signingTime}`);
    if (field.filter) lines.push(`- **Filter**: ${field.filter}`);
    if (field.subFilter) lines.push(`- **SubFilter**: ${field.subFilter}`);
    lines.push('');
  }

  pushOutsideForm(lines, outside);
  if (outside.length > 0) lines.push('');
  lines.push(`> ${analysis.note}`);

  return lines.join('\n');
}

/** フォームの木の外の署名のウィジェット（SPEC-READER-INSPECT-SIGNATURES-002） */
function pushOutsideForm(
  lines: string[],
  outside: SignaturesAnalysis['signaturesOutsideForm'],
): void {
  if (outside.length === 0) return;
  lines.push('', '## Signature Widgets Outside the Form (signaturesOutsideForm)', '');
  for (const widget of outside) {
    const object = widget.objectNumber === null ? 'direct object' : `object ${widget.objectNumber}`;
    lines.push(`### ${widget.fieldName} (page ${widget.page}, ${object})`, '');
    lines.push(`- **Signed**: ${widget.isSigned ? 'Yes' : 'No'}`);
    if (widget.signerName) lines.push(`- **Signer**: ${widget.signerName}`);
    if (widget.signingTime) lines.push(`- **Signing Time**: ${widget.signingTime}`);
    if (widget.filter) lines.push(`- **Filter**: ${widget.filter}`);
    if (widget.subFilter) lines.push(`- **SubFilter**: ${widget.subFilter}`);
  }
}

// ─── Internal helpers ────────────────────────────────────

/**
 * Format file size in human-readable form.
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Render tag tree as indented Markdown list (limited depth).
 */
function renderTagTree(node: TagNode, lines: string[], depth: number, maxDepth: number): void {
  if (depth > maxDepth) {
    lines.push(`${'  '.repeat(depth)}- ... (truncated at depth ${maxDepth})`);
    return;
  }

  const indent = '  '.repeat(depth);
  const contentSuffix = node.contentCount > 0 ? ` (${node.contentCount} content items)` : '';
  lines.push(`${indent}- **${node.role}**${contentSuffix}`);

  for (const child of node.children) {
    renderTagTree(child, lines, depth + 1, maxDepth);
  }
}

// ─── Tier 3: Comparison formatter ───────────────────────

/**
 * Format structure comparison results as Markdown.
 */
export function formatCompareStructureMarkdown(result: StructureComparison): string {
  const lines: string[] = ['# PDF Structure Comparison', ''];

  lines.push(`Comparing **${result.file1}** vs **${result.file2}**`);

  // SPEC-READER-COMMON-ERRORS-021: 当たるファイルごとに、ファイル名と同じことを 1 行書く
  // SPEC-READER-COMMON-ERRORS-024: 相互参照表を作り直して読んだファイルも、同じ形で 1 行書く
  const noteLines: string[] = [];
  const files = [
    [result.file1, 'file 1', result.scope?.file1],
    [result.file2, 'file 2', result.scope?.file2],
  ] as const;
  for (const [name, label, notes] of files) {
    if (notes?.crossReference) {
      noteLines.push(
        `- Cross-reference table of **${name}** (${label}): rebuilt from the objects found in ` +
          `the file, because the one in the file could not be read (${notes.crossReference.reason}). ` +
          'The compared values cover only the objects that are in the file (status: rebuilt)',
      );
    }
  }
  for (const [name, label, notes] of files) {
    if (notes?.afterEof) {
      noteLines.push(`- After the last %%EOF of **${name}** (${label}): ${notes.afterEof.reason}`);
    }
  }
  if (noteLines.length > 0) lines.push('', ...noteLines);

  // Property diff table
  lines.push('', '## Property Comparison', '');
  lines.push('| Property | File 1 | File 2 | Status |', '|---|---|---|---|');
  for (const diff of result.diffs) {
    const statusIcon = diff.status === 'match' ? '\u2705' : '\u274c';
    lines.push(`| ${diff.property} | ${diff.file1Value} | ${diff.file2Value} | ${statusIcon} |`);
  }

  // Font comparison
  const fc = result.fontComparison;
  lines.push('', '## Font Comparison', '');

  if (fc.inBoth.length > 0) {
    lines.push(`- **Shared fonts** (${fc.inBoth.length}): ${fc.inBoth.join(', ')}`);
  }
  if (fc.onlyInFile1.length > 0) {
    lines.push(
      `- **Only in ${result.file1}** (${fc.onlyInFile1.length}): ${fc.onlyInFile1.join(', ')}`,
    );
  }
  if (fc.onlyInFile2.length > 0) {
    lines.push(
      `- **Only in ${result.file2}** (${fc.onlyInFile2.length}): ${fc.onlyInFile2.join(', ')}`,
    );
  }
  if (fc.inBoth.length === 0 && fc.onlyInFile1.length === 0 && fc.onlyInFile2.length === 0) {
    lines.push('No fonts found in either document.');
  }

  lines.push('', '---', '', `**Summary**: ${result.summary}`);

  return lines.join('\n');
}

/**
 * Format a `TablesExtractionResult` as Markdown. Each extracted table is
 * rendered as a GitHub-flavoured Markdown table preceded by a `## Page N — Table M`
 * heading. When no header rows are present, an empty header row is synthesised
 * because Markdown requires one.
 */
export function formatTablesMarkdown(result: TablesExtractionResult): string {
  const lines: string[] = ['# Extracted Tables', ''];
  if (result.isTagged === null || result.tables === null) {
    // 🔴 「Tagged: No」「No tables were extracted」と書かない（#39）。
    lines.push('- **Tagged**: not read', '- **Tables Found**: not read');
    if (result.note) lines.push('', '## Note', '', `> ${result.note}`);
    return lines.join('\n');
  }
  lines.push(`- **Tagged**: ${result.isTagged ? 'Yes' : 'No'}`);
  lines.push(`- **Pages Scanned**: ${result.pagesScanned}`);
  lines.push(`- **Tables Found**: ${result.totalTables}`);

  if (result.note) {
    lines.push('', '## Note', '', `> ${result.note}`);
  }

  if (result.tables.length === 0) {
    lines.push('', 'No tables were extracted.');
    return lines.join('\n');
  }

  for (const table of result.tables) {
    const where =
      table.pages.length === 1 ? `Page ${table.pages[0]}` : `Pages ${formatPageList(table.pages)}`;
    lines.push('', `## Table ${table.index} — ${where}`, '');
    lines.push(renderTableAsMarkdown(table));
  }

  return lines.join('\n');
}

function renderTableAsMarkdown(table: ExtractedTable): string {
  const allRows = [...table.headerRows, ...table.bodyRows, ...table.footerRows];
  if (allRows.length === 0) return '_(empty table)_';

  // Column count = max cell count across all rows. Short rows are padded.
  const columnCount = allRows.reduce((m, r) => Math.max(m, r.cells.length), 0);
  if (columnCount === 0) return '_(empty table)_';

  const header =
    table.headerRows.length > 0
      ? table.headerRows[0]
      : { cells: Array.from({ length: columnCount }, () => ({ text: '', isHeader: true })) };

  const lines: string[] = [];
  lines.push(`| ${padCells(header.cells, columnCount).join(' | ')} |`);
  lines.push(`| ${Array.from({ length: columnCount }, () => '---').join(' | ')} |`);

  // Additional header rows beyond the first are rendered as body rows
  // (Markdown only supports a single header row).
  const remainingHeader = table.headerRows.slice(1);
  for (const row of [...remainingHeader, ...table.bodyRows, ...table.footerRows]) {
    lines.push(`| ${padCells(row.cells, columnCount).join(' | ')} |`);
  }

  return lines.join('\n');
}

function padCells(cells: { text: string }[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(cells[i]?.text ?? '');
  return out;
}

/**
 * locate_objects — object number → page and rectangle.
 *
 * The basis of each coordinate is printed next to it on purpose: a rectangle
 * taken from an annotation's own `/Rect` and one that is merely "the page this
 * content stream draws" are not the same claim, and a report that hides the
 * difference invites the second to be read as the first.
 */
export function formatObjectLocationsMarkdown(result: ObjectLocationResult): string {
  const lines: string[] = ['# Object Locations', ''];
  lines.push(
    'Coordinates are PDF user space (origin bottom-left, pt), normalised to `x1 < x2` and',
    '`y1 < y2` — the form `add_annotation` takes.',
    '',
  );

  for (const object of result.objects) {
    const label = [
      object.type ? `/${object.type}` : null,
      object.subtype ? `/${object.subtype}` : null,
      object.fieldName ? `"${object.fieldName}"` : null,
    ]
      .filter(Boolean)
      .join(' ');
    lines.push(`## Object ${object.objectNumber}${label ? ` — ${label}` : ''}`, '');

    if (!object.found) {
      lines.push('- **Not found in the document**');
      if (object.reason) lines.push(`- ${object.reason}`);
      lines.push('');
      continue;
    }

    if (object.locations.length === 0) {
      lines.push('- No location');
    } else {
      lines.push('| Page | Rect (x1, y1, x2, y2) | Basis |', '|---|---|---|');
      for (const location of object.locations) {
        const rect = location.rect
          ? `${location.rect.x1}, ${location.rect.y1}, ${location.rect.x2}, ${location.rect.y2}`
          : '—';
        lines.push(`| ${location.page ?? '—'} | ${rect} | ${location.basis} |`);
      }
    }
    if (object.reason) lines.push('', `> ${object.reason}`);
    lines.push('');
  }

  if (result.notes.length > 0) {
    lines.push('## Notes', '');
    for (const note of result.notes) lines.push(`- ${note}`);
  }

  return lines.join('\n');
}

// ─── inspect_catalog ─────────────────────────────────────────────────────────

/** One line for an entry that is absent or unreadable; null when it holds a value. */
function catalogStatusLine(
  entry: { status: 'absent' } | { status: 'unreadable'; reason: string } | object,
): string | null {
  if (!('status' in entry)) return null;
  if (entry.status === 'absent') return '- absent (the catalog has no such key)';
  if (entry.status === 'unreadable') return `- **unreadable**: ${entry.reason}`;
  return null;
}

/** 名前付きの行き先が解決できなかった理由（#68）。 */
function describeUnresolved(resolution: NamedDestinationResolution | undefined): string {
  if (!resolution || resolution.status === 'resolved') return '';
  return ` — ${resolution.status.replace(/_/g, ' ')}: ${resolution.reason}`;
}

function formatAction(action: ActionInfo): string {
  const parts = [`type **${action.type}**`];
  if (action.page !== null) parts.push(`page ${action.page}`);
  if (action.named !== null) {
    parts.push(
      `named destination "${action.named}"${action.page === null ? describeUnresolved(action.namedResolution) : ''}`,
    );
  }
  if (action.file !== null) parts.push(`file "${action.file}"`);
  if (action.uri !== null) parts.push(`URI ${action.uri}`);
  if (action.hasJavaScript) parts.push('**carries /JS**');
  if (action.next.length > 0) parts.push(`then /Next: ${action.next.join(' → ')}`);
  return parts.join(', ');
}

export function formatCatalogMarkdown(inv: CatalogInventory): string {
  const lines: string[] = ['# PDF Catalog Inventory', ''];
  if (inv.note) lines.push(`> ⚠️ ${inv.note}`, '');
  lines.push(`- **Encrypted**: ${inv.isEncrypted ? 'Yes' : 'No'}`);
  lines.push(`- **Collection (portfolio)**: ${inv.collection ? 'Yes' : 'No'}`);
  lines.push(
    `- **Associated files (/AF)**: ${inv.associatedFiles === null ? 'unreadable' : inv.associatedFiles}`,
  );

  // Outlines
  lines.push('', '## Outlines (bookmarks, §12.3.3)', '');
  const o = catalogStatusLine(inv.outlines);
  if (o) lines.push(o);
  else if (!('status' in inv.outlines)) {
    lines.push(
      `- **Items**: ${inv.outlines.count} (max depth ${inv.outlines.maxDepth})` +
        (inv.outlines.start > 1 ? `, listed from item ${inv.outlines.start}` : ''),
    );
    for (const item of inv.outlines.items) {
      const target =
        item.page !== null
          ? `→ p.${item.page}${item.named !== null ? ` (named "${item.named}")` : ''}`
          : item.named !== null
            ? `→ named "${item.named}"${describeUnresolved(item.namedResolution)}`
            : item.action !== null
              ? `→ action ${item.action}`
              : '';
      lines.push(
        `${'  '.repeat(item.depth - 1)}- ${item.title ?? '(untitled)'} ${target}`.trimEnd(),
      );
    }
    if (inv.outlines.truncated) {
      const next = inv.outlines.start + inv.outlines.items.length;
      lines.push(
        `- … ${inv.outlines.count - next + 1} more (pass outlineStart: ${next} to continue)`,
      );
    }
  }

  // Optional content
  lines.push('', '## Optional content (layers, §8.11.4)', '');
  const oc = catalogStatusLine(inv.optionalContent);
  if (oc) lines.push(oc);
  else if (!('status' in inv.optionalContent)) {
    const c = inv.optionalContent;
    lines.push(`- **Groups**: ${c.groups.length}`);
    for (const g of c.groups)
      lines.push(`  - ${g.name ?? '(unnamed)'}${g.ref ? ` (${g.ref})` : ''}`);
    if (c.defaultConfig) {
      lines.push(
        `- **Default configuration**: BaseState ${c.defaultConfig.baseState ?? 'ON (default)'}, ON ${c.defaultConfig.on}, OFF ${c.defaultConfig.off}`,
      );
    }
    if (c.alternateConfigs > 0) lines.push(`- **Alternate configurations**: ${c.alternateConfigs}`);
  }

  // Embedded files
  lines.push('', '## Embedded files (/Names → /EmbeddedFiles, §7.11.4)', '');
  const ef = catalogStatusLine(inv.embeddedFiles);
  if (ef) lines.push(ef);
  else if (!('status' in inv.embeddedFiles)) {
    const e = inv.embeddedFiles;
    lines.push(`- **Count**: ${e.count}${e.unreadable > 0 ? ` (${e.unreadable} unreadable)` : ''}`);
    if (e.files.length > 0) {
      lines.push(
        '',
        '| Key | File name | MIME type | Size | AFRelationship | Description |',
        '|---|---|---|---|---|---|',
      );
      for (const f of e.files) {
        lines.push(
          `| ${f.key} | ${f.fileName ?? '—'} | ${f.mimeType ?? '—'} | ${f.size === null ? '—' : formatFileSize(f.size)} | ${f.afRelationship ?? '—'} | ${f.description ?? '—'} |`,
        );
      }
    }
  }

  // Name trees
  lines.push('', '## Other name trees (/Names, §7.7.4)', '');
  const nm = catalogStatusLine(inv.names);
  if (nm) lines.push(nm);
  else if (!('status' in inv.names)) {
    lines.push(`- **Named destinations (/Dests)**: ${inv.names.dests ?? 'unreadable'}`);
    lines.push(
      `- **Document-level JavaScript (/JavaScript)**: ${inv.names.javaScript ?? 'unreadable'}${inv.names.javaScript ? ' — runs when the document is opened (§12.6.4.17)' : ''}`,
    );
  }

  // XMP
  lines.push('', '## XMP metadata (/Metadata, §14.3.2)', '');
  const m = inv.metadata;
  if (m.status === 'absent')
    lines.push(
      '- absent (the catalog has no /Metadata; get_metadata reads the Info dictionary, which is separate)',
    );
  else if (m.status === 'unreadable') lines.push(`- **unreadable**: ${m.reason}`);
  else {
    lines.push(
      `- **Packet**: ${formatFileSize(m.bytes)}${m.subtype ? `, /Subtype ${m.subtype}` : ''}`,
    );
    lines.push(
      `- **Namespaces**: ${m.namespaces.map((n) => n.prefix).join(', ') || '(none declared)'}`,
    );
    const d = m.declarations;
    lines.push('- **Declared** (as written — not verified here):');
    lines.push(
      `  - PDF/A (pdfaid): ${d.pdfaid ? `part ${d.pdfaid.part ?? '?'}${d.pdfaid.conformance ? d.pdfaid.conformance : ''}` : 'not declared'}`,
    );
    lines.push(
      `  - PDF/UA (pdfuaid): ${d.pdfuaid ? `part ${d.pdfuaid.part ?? '?'}` : 'not declared'}`,
    );
    lines.push(
      `  - TDM reservation (W3C TDMRep, tdm): ${d.tdm ? `reservation ${d.tdm.reservation ?? '?'}${d.tdm.policy ? `, policy ${d.tdm.policy}` : ''}` : 'not declared'}`,
    );
    if (m.xml !== undefined) lines.push('', '```xml', m.xml, '```');
  }

  // Actions
  lines.push('', '## Actions on open (/OpenAction, /AA — §7.7.2, §12.6)', '');
  const oa = catalogStatusLine(inv.openAction);
  if (oa) lines.push(`- **OpenAction**: ${oa.replace(/^- /, '')}`);
  else if (!('status' in inv.openAction))
    lines.push(`- **OpenAction**: ${formatAction(inv.openAction)}`);
  const aa = catalogStatusLine(inv.additionalActions);
  if (aa) lines.push(`- **Additional actions (/AA)**: ${aa.replace(/^- /, '')}`);
  else if (!('status' in inv.additionalActions)) {
    const entries = Object.entries(inv.additionalActions);
    lines.push(`- **Additional actions (/AA)**: ${entries.length}`);
    for (const [trigger, action] of entries) lines.push(`  - ${trigger}: ${formatAction(action)}`);
  }

  return lines.join('\n');
}

function escapeTableCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}
