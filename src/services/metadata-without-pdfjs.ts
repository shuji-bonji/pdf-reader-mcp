/**
 * pdf.js がファイルを開けなかったときのメタデータの読み（SPEC-READER-GET-METADATA-004、#155）。
 *
 * 相互参照表を作り直した読み（`@normativepdf/recover`）でカタログを読めたファイルについて、
 * 文書情報辞書（ISO 32000-2 §14.3.3）・メタデータストリーム（§14.3.2）・ページの木（§7.7.3）から
 * 読める項目を返す。pdf.js の読みに頼っている項目（`isLinearized`・`hasSignatures`）は、
 * この読み方では読んでいないので `null` にする —— `false` と書くと「無いと観測した」になる。
 */

import { open } from 'node:fs/promises';
import { asDict, boolOf, get, nameOf, resolved, textOf } from '@normativepdf/recover';
import type { PdfDocument } from 'normativepdf';
import { pageCountWithoutPdfjs } from '../tools/tier1/get-page-count.js';
import type { DocumentMetadataField, PdfMetadata } from '../types.js';
import { getFileSize } from '../utils/pdf-helpers.js';
import { mergeDocumentMetadata } from './pdfjs-service.js';
import type { PartOutcome } from './reading-scope.js';
import { detectEncryption, lockedOut, openPdf, readCatalog } from './recover-service.js';
import { readDocumentXmp } from './xmp-service.js';

/** `get_metadata` が、pdf.js で開けなかったファイルに返す形。 */
export type MetadataWithoutPdfjs = Omit<
  PdfMetadata,
  'pageCount' | 'isLinearized' | 'hasSignatures'
> & {
  /** ページの木を最後までたどれなかったときは null（SPEC-READER-GET-PAGE-COUNT-003）。 */
  pageCount: number | null;
  /** この読み方では読んでいない。 */
  isLinearized: null;
  /** この読み方では読んでいない。 */
  hasSignatures: null;
  scope: { documentOpen: Extract<PartOutcome, { status: 'failed' }> };
};

const INFO_KEYS: Record<DocumentMetadataField, string> = {
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  keywords: 'Keywords',
  creator: 'Creator',
  producer: 'Producer',
  creationDate: 'CreationDate',
  modificationDate: 'ModDate',
};

/** ファイルの先頭の `%PDF-x.y`（§7.5.2）。読めなければ null。 */
async function headerVersion(filePath: string): Promise<string | null> {
  const handle = await open(filePath, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(1024), 0, 1024, 0);
    const match = /%PDF-(\d\.\d)/.exec(buffer.subarray(0, bytesRead).toString('latin1'));
    return match?.[1] ?? null;
  } finally {
    await handle.close();
  }
}

/** カタログの `/Version` がヘッダーより後の版なら、そちら（§7.5.2、Table 29）。 */
function laterVersion(header: string | null, catalogVersion: string | null): string | null {
  if (catalogVersion === null || !/^\d\.\d$/.test(catalogVersion)) return header;
  if (header === null) return catalogVersion;
  return Number(catalogVersion) > Number(header) ? catalogVersion : header;
}

/**
 * pdf.js を使わずにメタデータを読む。カタログを読めない・鍵を導けないときは null
 * （呼んだ側が元のエラーを返す）。
 */
export async function getMetadataWithoutPdfjs(
  filePath: string,
  documentOpen: Extract<PartOutcome, { status: 'failed' }>,
): Promise<MetadataWithoutPdfjs | null> {
  let doc: PdfDocument;
  try {
    const opened = await openPdf(filePath);
    if (lockedOut(opened.scope)) return null;
    doc = opened.doc;
  } catch {
    return null;
  }
  const { catalog, unreadable } = await readCatalog(doc);
  if (unreadable || catalog === null) return null;

  const info = asDict(await resolved(doc, get(doc.trailer, 'Info')).catch(() => null));
  const fromInfo = Object.fromEntries(
    await Promise.all(
      (Object.entries(INFO_KEYS) as [DocumentMetadataField, string][]).map(async ([field, key]) => [
        field,
        textOf(await resolved(doc, get(info, key)).catch(() => null)),
      ]),
    ),
  ) as Record<DocumentMetadataField, string | null>;

  const pdfVersion = laterVersion(
    await headerVersion(filePath),
    nameOf(await resolved(doc, get(catalog, 'Version')).catch(() => null)),
  );
  const xmp = await readDocumentXmp(filePath);
  const merged = mergeDocumentMetadata(
    fromInfo,
    xmp.status === 'read' ? xmp.fields : null,
    pdfVersion,
  );
  const markInfo = asDict(await resolved(doc, get(catalog, 'MarkInfo')).catch(() => null));
  const pages = await pageCountWithoutPdfjs(filePath);

  return {
    ...merged.values,
    pageCount: pages?.pageCount ?? null,
    pdfVersion,
    isLinearized: null,
    isEncrypted: await detectEncryption(filePath),
    isTagged: boolOf(await resolved(doc, get(markInfo, 'Marked')).catch(() => null)) === true,
    hasSignatures: null,
    fileSize: await getFileSize(filePath),
    metadataSources: merged.sources,
    metadataConflicts: merged.conflicts,
    xmpMetadata: xmp.status === 'read' ? { status: 'read' } : xmp,
    scope: { documentOpen },
  };
}
