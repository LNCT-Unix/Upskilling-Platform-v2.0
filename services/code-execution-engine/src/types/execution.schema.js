import { z } from "zod";

export const SUPPORTED_LANGUAGES = ["java"];
export const MAX_SOURCE_BYTES = 64 * 1024;
export const MAX_STDIN_BYTES = 64 * 1024;

export const executeRequestSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES).default("java"),
  sourceCode: z
    .string()
    .min(1, "sourceCode is required")
    .refine(
      (val) => Buffer.byteLength(val, "utf8") <= MAX_SOURCE_BYTES,
      `sourceCode must not exceed ${MAX_SOURCE_BYTES} bytes`
    ),
  stdin: z
    .string()
    .refine(
      (val) => Buffer.byteLength(val, "utf8") <= MAX_STDIN_BYTES,
      `stdin must not exceed ${MAX_STDIN_BYTES} bytes`
    )
    .optional()
    .default("")
});
