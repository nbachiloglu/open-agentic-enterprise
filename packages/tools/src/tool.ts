import { z } from 'zod';

/**
 * Tool contract (MCP-shaped). Phase 1 defines the interface and a registry;
 * Phase 3 wraps real connectors (Gmail, tickets) as MCP servers using the
 * official SDK. Least privilege: one tool does one thing; read and write
 * tools are separate; irreversible tools declare `irreversible: true` and
 * the orchestrator routes them through human approval (llm-agents module).
 */

export const ToolEffect = z.enum(['read', 'write', 'irreversible']);
export type ToolEffect = z.infer<typeof ToolEffect>;

/**
 * Optional second argument handed to a tool's execute by the orchestrator:
 * the step context carrying the run's token-usage accumulator (review
 * finding F3 / usage-wiring fix). Tools that call a model add their usage
 * here; the run loop enforces budgets.maxTokens against it. Tools that make
 * no model calls simply ignore it. Optional so existing single-parameter
 * registrations (apps/api: triage, approval, a2a) keep compiling unchanged.
 */
export interface ToolStepContext {
  /** Tokens consumed so far in this run; steps add to it. */
  usage: { tokens: number };
}

export interface ToolDefinition<TInput extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  inputSchema: TInput;
  effect: ToolEffect;
  execute(input: z.infer<TInput>, ctx?: ToolStepContext): Promise<unknown>;
}