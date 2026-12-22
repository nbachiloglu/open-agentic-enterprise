import { z } from 'zod';

/**
 * Shared Zod schemas — the contract between API, agents and tools.
 * Change the schema first, then both sides (PLAN.md §3.1).
 */

export const Role = z.enum(['admin', 'approver', 'member']);
export type Role = z.infer<typeof Role>;

export const DocumentStatus = z.enum(['uploaded', 'chunking', 'indexed', 'failed']);
export type DocumentStatus = z.infer<typeof DocumentStatus>;

export const ApprovalStatus = z.enum(['pending', 'approved', 'rejected', 'expired']);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;

/** A chunk of an indexed document, with its source for citation. */
export const ChunkSchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
  documentTitle: z.string(),
  text: z.string(),
  ordinal: z.number().int().nonnegative(),
});
export type Chunk = z.infer<typeof ChunkSchema>;

/** A RAG answer with its citations. Answers never fabricate: no chunk, no claim. */
export const CitedAnswerSchema = z.object({
  answer: z.string(),
  citations: z.array(
    z.object({
      chunkId: z.string().uuid(),
      documentTitle: z.string(),
      excerpt: z.string(),
    }),
  ),
});
export type CitedAnswer = z.infer<typeof CitedAnswerSchema>;