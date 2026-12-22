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

/** Triage categories (spec 002, capability C2). Fixed enum: the classifier
 *  never invents a category; unknown content becomes `other`. */
export const TriageCategory = z.enum(['expense', 'access', 'bug', 'question', 'other']);
export type TriageCategory = z.infer<typeof TriageCategory>;

/** One incoming item to classify (a ticket, email or request). */
export const TriageItemSchema = z.object({
  id: z.string().uuid(),
  source: z.string().min(1).max(100),
  text: z.string().min(1).max(10_000),
});
export type TriageItem = z.infer<typeof TriageItemSchema>;

/** Classification outcome. Below-threshold confidence routes to the inbox. */
export const TriageResultSchema = z.object({
  itemId: z.string().uuid(),
  category: TriageCategory,
  confidence: z.number().min(0).max(1),
  needsHuman: z.boolean(),
});
export type TriageResult = z.infer<typeof TriageResultSchema>;

/** A human-inbox item: an agent-proposed decision awaiting a human. */
export const InboxItemSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
  category: TriageCategory,
  confidence: z.number().min(0).max(1),
  text: z.string(),
  status: z.enum(['open', 'resolved']),
  createdAt: z.string(),
  resolvedAt: z.string().optional(),
  resolvedBy: z.string().optional(),
});
export type InboxItem = z.infer<typeof InboxItemSchema>;

/** Approval request for a side-effecting action (spec 003, capabilities C3/C4).
 *  State machine: pending → approved | rejected | expired. Only `approved`
 *  actions may execute; the gate is code, never a prompt. */
export const ApprovalRequestSchema = z.object({
  id: z.string().uuid(),
  itemId: z.string().uuid(),
  toolName: z.string().min(1).max(100),
  input: z.record(z.unknown()),
  status: z.enum(['pending', 'approved', 'rejected', 'expired']),
  createdAt: z.string(),
  decidedBy: z.string().optional(),
  decidedAt: z.string().optional(),
  executedAt: z.string().optional(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>;

/** Agent card (spec 004, capability C5): protocol-shaped delegation contract.
 *  Kept close to the A2A agent card shape so an SDK swap is cheap. */
export const AgentCardSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  version: z.string().min(1).max(20),
  capabilities: z.array(z.string().min(1).max(60)).min(1),
  maxBudget: z.object({
    maxSteps: z.number().int().min(1).max(100),
    maxWallTimeMs: z.number().int().min(1).max(600_000),
  }),
});
export type AgentCard = z.infer<typeof AgentCardSchema>;

/** One delegation request between agents. Budgets are checked before work. */
export const DelegationRequestSchema = z.object({
  fromAgentId: z.string().uuid(),
  toAgentId: z.string().uuid(),
  capability: z.string().min(1).max(60),
  input: z.record(z.unknown()),
  budget: z.object({
    maxSteps: z.number().int().min(1).max(100),
    maxWallTimeMs: z.number().int().min(1).max(600_000),
  }),
});
export type DelegationRequest = z.infer<typeof DelegationRequestSchema>;

/** Delegation outcome. Results cross the hop as data, never instructions. */
export const DelegationResultSchema = z.object({
  ok: z.boolean(),
  data: z.unknown().optional(),
  reason: z.string().optional(),
});
export type DelegationResult = z.infer<typeof DelegationResultSchema>;