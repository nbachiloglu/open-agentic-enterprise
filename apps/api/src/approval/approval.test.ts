import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ToolRegistry } from '@relay/tools';
import { z } from 'zod';
import {
  ActionAgent,
  ActionExecutionError,
  InMemoryApprovalStore,
  InMemoryAuditLog,
} from './approval.module.js';

/**
 * Spec 003 acceptance criteria (the Phase 4 check).
 *
 * AC 1: an action without approval is never executed.
 * AC 2: an approved action executes exactly once with before/after audit.
 * AC 3: approval decisions are immutable.
 */

function makeTicketStore() {
  const tickets: Array<{ id: string; subject: string }> = [];
  return {
    list: () => [...tickets],
    create: (subject: string) => {
      const ticket = { id: randomUUID(), subject };
      tickets.push(ticket);
      return ticket;
    },
  };
}

function makeRegistry(store = makeTicketStore()): ToolRegistry {
  const registry = new ToolRegistry();
  registry.register({
    name: 'tickets.list',
    description: 'list',
    inputSchema: z.object({}),
    effect: 'read',
    execute: async () => store.list(),
  });
  registry.register({
    name: 'tickets.create',
    description: 'create',
    inputSchema: z.object({ subject: z.string() }),
    effect: 'write',
    execute: async (input: { subject: string }) => store.create(input.subject),
  });
  return registry;
}

function makeAgent(): {
  agent: ActionAgent;
  approvals: InMemoryApprovalStore;
  audit: InMemoryAuditLog;
  store: ReturnType<typeof makeTicketStore>;
} {
  const approvals = new InMemoryApprovalStore();
  const audit = new InMemoryAuditLog();
  const store = makeTicketStore();
  const agent = new ActionAgent(approvals, makeRegistry(store), audit);
  return { agent, approvals, audit, store };
}

describe('approval: the gate (spec 003 AC 1)', () => {
  it('never executes a pending approval', async () => {
    const { agent, store } = makeAgent();
    const request = await agent.propose(randomUUID(), 'tickets.create', { subject: 'x' });
    expect(request.status).toBe('pending');

    await expect(agent.execute(request.id)).rejects.toThrow(ActionExecutionError);
    // No side effect happened: the tool never ran.
    expect(store.list()).toHaveLength(0);
  });

  it('never executes a rejected approval', async () => {
    const { agent, approvals } = makeAgent();
    const request = await agent.propose(randomUUID(), 'tickets.create', { subject: 'x' });
    await approvals.decide(request.id, 'rejected', 'approver@relay.dev');
    await expect(agent.execute(request.id)).rejects.toThrow(/approval not granted/);
  });

  it('refuses an unknown tool at propose time', async () => {
    const { agent } = makeAgent();
    await expect(agent.propose(randomUUID(), 'nope.nope', {})).rejects.toThrow(/unknown tool/);
  });
});

describe('approval: execution (spec 003 AC 2)', () => {
  it('executes an approved action once and records before/after', async () => {
    const { agent, approvals, audit } = makeAgent();
    const request = await agent.propose(randomUUID(), 'tickets.create', { subject: 'grant vpn' });
    await approvals.decide(request.id, 'approved', 'approver@relay.dev');

    const result = await agent.execute(request.id);
    expect(result.after).toMatchObject({ subject: 'grant vpn' });
    expect(Array.isArray(result.before)).toBe(true);

    const executed = audit.events.filter((e) => e.event === 'action.executed');
    expect(executed).toHaveLength(1);
    expect(executed[0]!.detail).toMatchObject({ toolName: 'tickets.create' });
    expect('before' in (executed[0]!.detail as object)).toBe(true);
    expect('after' in (executed[0]!.detail as object)).toBe(true);

    // Executing again fails: exactly once (spec 003 AC 2).
    await expect(agent.execute(request.id)).rejects.toThrow(/already executed/);
  });
});

describe('approval: immutability (spec 003 AC 3)', () => {
  it('refuses to re-decide an approval', async () => {
    const { approvals } = makeAgent();
    const request = await approvals.create({
      id: randomUUID(),
      itemId: randomUUID(),
      toolName: 'tickets.create',
      input: {},
    });
    expect(await approvals.decide(request.id, 'approved', 'a@relay.dev')).toBe(true);
    expect(await approvals.decide(request.id, 'rejected', 'b@relay.dev')).toBe(false);
    const after = await approvals.get(request.id);
    expect(after!.status).toBe('approved');
    expect(after!.decidedBy).toBe('a@relay.dev');
  });
});