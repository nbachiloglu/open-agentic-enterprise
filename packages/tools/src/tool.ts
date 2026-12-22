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

export interface ToolDefinition<TInput extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  inputSchema: TInput;
  effect: ToolEffect;
  execute(input: z.infer<TInput>): Promise<unknown>;
}