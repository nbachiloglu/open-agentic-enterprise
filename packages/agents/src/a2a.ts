import type { AgentCard, DelegationRequest, DelegationResult } from '@relay/shared';

/**
 * A2A delegation layer (spec 004, capability C5).
 *
 * In-process in Phase 5, but protocol-shaped: the AgentCard and
 * DelegationRequest contracts mirror the A2A agent-card format so a swap to
 * the official SDK is cheap (PLAN.md risk note). Delegation checks are code,
 * never prompts; results cross the hop as data, never instructions.
 */

export type AgentHandler = (input: Record<string, unknown>) => Promise<unknown>;

export class AgentRegistry {
  private cards = new Map<string, AgentCard>();
  private handlers = new Map<string, AgentHandler>();

  register(card: AgentCard, handler: AgentHandler): void {
    if (this.cards.has(card.id)) {
      throw new Error(`agent already registered: ${card.id}`);
    }
    this.cards.set(card.id, card);
    this.handlers.set(card.id, handler);
  }

  get(id: string): AgentCard | undefined {
    return this.cards.get(id);
  }

  list(): AgentCard[] {
    return [...this.cards.values()];
  }

  handler(id: string): AgentHandler | undefined {
    return this.handlers.get(id);
  }
}

/**
 * Delegator: performs the three checks (known agent, declared capability,
 * fitting budget) before any work runs, then invokes the handler.
 */
export class Delegator {
  constructor(private readonly registry: AgentRegistry) {}

  async delegate(request: DelegationRequest): Promise<DelegationResult> {
    // Check 1: the delegate exists (spec 004 AC 4).
    const card = this.registry.get(request.toAgentId);
    if (!card) {
      return { ok: false, reason: `unknown agent: ${request.toAgentId}` };
    }
    // Check 2: the delegate declares the capability (spec 004 AC 2).
    if (!card.capabilities.includes(request.capability)) {
      return { ok: false, reason: `capability not declared: ${request.capability}` };
    }
    // Check 3: the requested budget fits the delegate's max budget (AC 3).
    if (
      request.budget.maxSteps > card.maxBudget.maxSteps ||
      request.budget.maxWallTimeMs > card.maxBudget.maxWallTimeMs
    ) {
      return { ok: false, reason: 'budget exceeds delegate maximum' };
    }

    const handler = this.registry.handler(request.toAgentId);
    if (!handler) {
      return { ok: false, reason: `no handler for agent: ${request.toAgentId}` };
    }
    try {
      const data = await handler(request.input);
      return { ok: true, data };
    } catch (err) {
      // A delegate failure is data too: reported, never propagated blindly.
      return { ok: false, reason: err instanceof Error ? err.message : 'delegate failed' };
    }
  }
}