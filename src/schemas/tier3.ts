/**
 * Zod schemas for Tier 3 tools.
 */

import { z } from 'zod';
import { AllowLargeFileSchema, FilePathSchema, ResponseFormatSchema } from './common.js';

/** compare_structure */
export const CompareStructureSchema = z
  .object({
    filePath1: FilePathSchema.describe(
      'Path to the first PDF file (absolute, or relative to the input / output folders)',
    ),
    filePath2: FilePathSchema.describe(
      'Path to the second PDF file (absolute, or relative to the input / output folders)',
    ),
    responseFormat: ResponseFormatSchema,
    allowLargeFile: AllowLargeFileSchema,
  })
  .strict();

// Export inferred types
export type CompareStructureInput = z.infer<typeof CompareStructureSchema>;
