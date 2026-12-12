/**
 * Zod schemas for Tier 3 tools.
 */

import { z } from 'zod';
import { FilePathSchema, ResponseFormatSchema } from './common.js';

/** compare_structure */
export const CompareStructureSchema = z
  .object({
    file_path_1: FilePathSchema.describe(
      'Path to the first PDF file (absolute, or relative to the input / output folders)',
    ),
    file_path_2: FilePathSchema.describe(
      'Path to the second PDF file (absolute, or relative to the input / output folders)',
    ),
    response_format: ResponseFormatSchema,
  })
  .strict();

// Export inferred types
export type CompareStructureInput = z.infer<typeof CompareStructureSchema>;
