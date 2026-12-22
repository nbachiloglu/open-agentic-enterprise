import { describe, expect, it } from 'vitest';
import { DelegationRequestSchema } from '@relay/shared';
import { AgentDirectory, TRIAGE_AGENT_ID } from './a2a.module.js';

function makeRequest(overrides: Record<string, unknown> = {}) {
  return DelegationRequestSchema.parse({
    fromAgentId: '22222222-2222-4222-8222-222222222222',
    toAgentId: TRIAGE_AGENT_ID,
    capability: 'classify',
    input: { text: 'expense reimbursement request for invoice 42' },
    budget: { maxSteps: 2, maxWallTimeMs: 1000 },
    ...overrides,
  });
}

describe('a2a api: agent directory', () => {
  it('lists the registered triage agent card', () => {
    const directory = new AgentDirectory();
    const cards = directory.listCards();
    expect(cards).toHaveLength(1);
    expect(cards[0]?.id).toBe(TRIAGE_AGENT_ID);
    expect(cards[0]?.capabilities).toContain('classify');
  });

  it('delegates classification to the triage agent (AC 1)', async () => {
    const directory = new AgentDirectory();
    const result = await directory.delegate(makeRequest());
    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({ category: 'expense' });
  });

  it('denies an undeclared capability (AC 2)', async () => {
    const directory = new AgentDirectory();
    const result = await directory.delegate(makeRequest({ capability: 'delete-everything' }));
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/capability not declared/);
  });

  it('denies an over-budget delegation (AC 3)', async () => {
    const directory = new AgentDirectory();
    const result = await directory.delegate(
      makeRequest({ budget: { maxSteps: 50, maxWallTimeMs: 1000 } }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/budget exceeds/);
  });

  it('denies delegation to an unknown agent (AC 4)', async () => {
    const directory = new AgentDirectory();
    const result = await directory.delegate(
      makeRequest({ toAgentId: '99999999-9999-4999-8999-999999999999' }),
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/unknown agent/);
  });
});