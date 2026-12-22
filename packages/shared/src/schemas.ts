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

/** Orchestrator run lifecycle (spec 001). */
export const RunStatus = z.enum(['pending', 'running', 'completed', 'failed', 'parked']);
export type RunStatus = z.infer<typeof RunStatus>;

/** A step within a run plan. Control flow is code, never model output. */
export const RunStepSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Tool name resolved from the ToolRegistry; inline steps omit it. */
  tool: z.string().optional(),
  /** Only idempotent steps may be retried after a transient failure. */
  idempotent: z.boolean().default(false),
  maxAttempts: z.number().int().min(1).max(10).default(3),
});
export type RunStep = z.infer<typeof RunStepSchema>;

/** Hard limits a run may not exceed (spec 001). */
export const RunBudgetSchema = z.object({
  maxSteps: z.number().int().min(1).default(20),
  maxWallTimeMs: z.number().int().min(1).default(60_000),
  /** Counted when a model is wired; enforced as zero-cost now. */
  maxTokens: z.number().int().min(0).default(0),
});
export type RunBudget = z.infer<typeof RunBudgetSchema>;

export const RunPlanSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  steps: z.array(RunStepSchema).min(1),
  budgets: RunBudgetSchema,
});
export type RunPlan = z.infer<typeof RunPlanSchema>;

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