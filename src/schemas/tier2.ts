/**
 * Zod schemas for Tier 2 tools.
 */

import { z } from 'zod';
import {
  AllowLargeFileSchema,
  FilePathSchema,
  PagesSchema,
  ResponseFormatSchema,
} from './common.js';

/** inspect_structure */
export const InspectStructureSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_tags */
export const InspectTagsSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_struct_parents */
export const InspectStructParentsSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_fonts */
export const InspectFontsSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_annotations */
export const InspectAnnotationsSchema = z
  .object({
    filePath: FilePathSchema,
    pages: PagesSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_catalog */
export const InspectCatalogSchema = z
  .object({
    filePath: FilePathSchema,
    maxOutlineItems: z
      .number()
      .int()
      .min(1)
      .max(500)
      .default(50)
      .describe(
        'How many outline (bookmark) items to list. The count and depth are always computed over the whole tree.',
      ),
    outlineStart: z
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(1)
      .describe(
        'Which outline item to start the list at, counted from 1 in document order (depth-first over /First and /Next). Pass the value a cut response names to continue the list.',
      ),
    includeXmp: z
      .boolean()
      .default(false)
      .describe(
        'Return the XMP packet text itself (capped at 64 KiB). Off by default: the declared values are extracted either way.',
      ),
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** locate_objects */
export const LocateObjectsSchema = z
  .object({
    filePath: FilePathSchema,
    objectNumbers: z
      .array(z.number().int().min(1))
      .min(1)
      .max(200)
      .describe(
        'Object numbers to locate, e.g. [25, 27]. Typically the objects ' +
          "pdf-verify-mcp's verify_integrity reported as changed.",
      ),
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** extract_structured_text */
export const ExtractStructuredTextSchema = z
  .object({
    filePath: FilePathSchema,
    pages: PagesSchema.describe(
      'Page range to process. Format: "1-5", "3", or "1,3,5-7". Omit for all pages. ' +
        'An element that touches the range is returned whole, even if it continues outside it.',
    ),
    roles: z
      .array(z.string())
      .optional()
      .describe(
        'Structure types to include, e.g. ["H1","H2"] to extract an outline. Omit for all roles.',
      ),
    includeBbox: z
      .boolean()
      .optional()
      .default(false)
      .describe(
        'Also report where each element is drawn, as boxes: one rectangle per page in PDF ' +
          'default user space (origin bottom-left, pt, normalised) — the form pdf-writer-mcp ' +
          'add_annotation takes. Each carries a basis: "layout-attribute-bbox" (the /BBox the ' +
          'file declares) or "text-extent" (measured from the element\'s text; images and ' +
          'vector art contribute nothing). Elements with no rectangle carry boxNote saying why. ' +
          'Off by default: it costs a second pass over every page.',
      ),
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_signatures */
export const InspectSignaturesSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** inspect_form（SPEC-READER-INSPECT-FORM-001） */
export const InspectFormSchema = z
  .object({
    filePath: FilePathSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

/** extract_tables — Tagged PDF Table → Markdown */
export const ExtractTablesSchema = z
  .object({
    filePath: FilePathSchema,
    pages: PagesSchema,
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

// Export inferred types
export type InspectStructureInput = z.infer<typeof InspectStructureSchema>;
export type InspectTagsInput = z.infer<typeof InspectTagsSchema>;
export type InspectStructParentsInput = z.infer<typeof InspectStructParentsSchema>;
export type InspectFontsInput = z.infer<typeof InspectFontsSchema>;
export type InspectAnnotationsInput = z.infer<typeof InspectAnnotationsSchema>;
export type InspectCatalogInput = z.infer<typeof InspectCatalogSchema>;
export type InspectSignaturesInput = z.infer<typeof InspectSignaturesSchema>;
export type InspectFormInput = z.infer<typeof InspectFormSchema>;
export type ExtractTablesInput = z.infer<typeof ExtractTablesSchema>;
export type ExtractStructuredTextInput = z.infer<typeof ExtractStructuredTextSchema>;
export type LocateObjectsInput = z.infer<typeof LocateObjectsSchema>;
