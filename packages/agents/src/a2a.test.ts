import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { AgentCardSchema, DelegationRequestSchema } from '@relay/shared';

import { AgentRegistry, Delegator } from './a2a.js';

const card = AgentCardSchema.parse({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Triage Agent',
  version: '1.0.0',
  capabilities: ['classify', 'summarize'],
  maxBudget: { maxSteps: 3, maxWallTimeMs: 5000 },
});

function makeRegistry(): AgentRegistry {
  const registry = new AgentRegistry();
  registry.register(card, async (input) => ({ echoed: input }));
  return registry;
}

function makeRequest(
  overrides: Record<string, unknown> = {},
): z.infer<typeof DelegationRequestSchema> {
  return DelegationRequestSchema.parse({
    fromAgentId: '22222222-2222-4222-8222-222222222222',
    toAgentId: card.id,
    capability: 'classify',
    input: { text: 'expense report' },
    budget: { maxSteps: 2, maxWallTimeMs: 1000 },
    ...overrides,
  });
}

describe('a2a: valid delegation (AC 1)', () => {
  it('executes the delegate handler and returns data', async () => {
    const delegator = new Delegator(makeRegistry());
    const result = await delegator.delegate(makeRequest());
    expect(result.ok).toBe(true);
    expect(result.data).toEqual({ echoed: { text: 'expense report' } });
  });
});

describe('a2a: capability checks (AC 2)', () => {
  it('denies an undeclared capability before invoking the handler', async () => {
    let invoked = false;
    const registry = new AgentRegistry();
    registry.register(card, async () => {
      invoked = true;
      return {};
    });
    const delegator = new Delegator(registry);
    const result = await delegator.delegate(makeRequest({ capability: 'delete-everything' }));
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/capability not declared/);
    expect(invoked).toBe(false);
  });
});

describe('a2a: budget checks (AC 3)', () => {
  it('denies a request whose steps exceed the delegate maximum', async () => {
    const delegator = new Delegator(makeRegistry());
    const result = await delegator.delegate(
      makeRequest({ budget: { maxSteps: 10, maxWallTimeMs: 1000 } }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/budget exceeds/);
  });

  it('denies a request whose wall time exceeds the delegate maximum', async () => {
    const delegator = new Delegator(makeRegistry());
    const result = await delegator.delegate(
      makeRequest({ budget: { maxSteps: 2, maxWallTimeMs: 10000 } }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/budget exceeds/);
  });
});

describe('a2a: unknown agent (AC 4)', () => {
  it('denies delegation to an agent not in the registry', async () => {
    const delegator = new Delegator(makeRegistry());
    const result = await delegator.delegate(
      makeRequest({ toAgentId: '99999999-9999-4999-8999-999999999999' }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/unknown agent/);
  });
});

describe('a2a: registry and error semantics', () => {
  it('rejects duplicate agent registration', () => {
    const registry = new AgentRegistry();
    registry.register(card, async () => ({}));
    expect(() => registry.register(card, async () => ({}))).toThrow(/already registered/);
  });

  it('returns handler errors as data, not exceptions', async () => {
    const registry = new AgentRegistry();
    registry.register(card, async () => {
      throw new Error('delegate exploded');
    });
    const delegator = new Delegator(registry);
    const result = await delegator.delegate(makeRequest());
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/delegate exploded/);
  });

  it('lists registered cards', () => {
    const registry = makeRegistry();
    expect(registry.list()).toHaveLength(1);
    expect(registry.list()[0]?.name).toBe('Triage Agent');
  });
});