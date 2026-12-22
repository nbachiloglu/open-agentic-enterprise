import { describe, expect, it } from 'vitest';
import { ToolRegistry } from '@relay/tools';
import {
  InMemoryInboxStore,
  InMemoryAuditLog,
  InMemoryTicketStore,
  TriageService,
  registerTicketTools,
} from './triage.module.js';

/**
 * Spec 002 acceptance criteria 2–4 (the API-side checks).
 *
 * AC 2: below-threshold item lands in the inbox and is not auto-routed.
 * AC 3: at/above-threshold item is routed and does NOT appear in the inbox.
 * AC 4: connector tools are registered and callable; tickets.create is write.
 */

function makeService(): TriageService {
  return new TriageService(new InMemoryInboxStore(), new InMemoryAuditLog());
}

describe('triage: routing (spec 002 AC 2 & AC 3)', () => {
  it('routes a low-confidence item to the inbox (AC 2)', async () => {
    const service = makeService();
    const result = await service.ingest({
      source: 'email',
      text: 'hello there friend', // no category signal → other @ 0.2
    });
    expect(result.needsHuman).toBe(true);
    expect(result.category).toBe('other');
    expect(result.inboxId).toBeDefined();

    const inbox = await service.listInbox();
    expect(inbox).toHaveLength(1);
    expect(inbox[0]!.itemId).toBe(result.itemId);
  });

  it('auto-routes a high-confidence item and keeps it out of the inbox (AC 3)', async () => {
    const service = makeService();
    const result = await service.ingest({
      source: 'ticket',
      text: 'I need a reimbursement for my invoice and receipt from the vendor purchase',
    });
    expect(result.needsHuman).toBe(false);
    expect(result.category).toBe('expense');
    expect(result.inboxId).toBeUndefined();

    const inbox = await service.listInbox();
    expect(inbox).toHaveLength(0);
  });

  it('audits classification and inbox transitions', async () => {
    const audit = new InMemoryAuditLog();
    const service = new TriageService(new InMemoryInboxStore(), audit);
    const result = await service.ingest({ source: 'email', text: 'random noise' });
    expect(audit.events.some((e) => e.event === 'triage.classified')).toBe(true);
    expect(audit.events.some((e) => e.event === 'inbox.item-added')).toBe(true);

    await service.resolveInbox(result.inboxId!, 'admin@relay.dev');
    expect(audit.events.some((e) => e.event === 'inbox.item-resolved')).toBe(true);
  });

  it('resolves an inbox item exactly once', async () => {
    const service = makeService();
    const result = await service.ingest({ source: 'email', text: 'gibberish zzz' });
    expect(result.needsHuman).toBe(true);
    expect(await service.resolveInbox(result.inboxId!, 'approver@relay.dev')).toBe(true);
    expect(await service.resolveInbox(result.inboxId!, 'approver@relay.dev')).toBe(false);
    expect(await service.listInbox()).toHaveLength(0);
  });
});

describe('triage: connector tools (spec 002 AC 4)', () => {
  it('registers tickets.list as read and tickets.create as write', () => {
    const registry = new ToolRegistry();
    registerTicketTools(registry, new InMemoryTicketStore());

    const list = registry.get('tickets.list');
    const create = registry.get('tickets.create');
    expect(list).toBeDefined();
    expect(create).toBeDefined();
    expect(list!.effect).toBe('read');
    expect(create!.effect).toBe('write');
  });

  it('tools are callable through the registry', async () => {
    const registry = new ToolRegistry();
    const store = new InMemoryTicketStore();
    registerTicketTools(registry, store);

    const createTool = registry.get('tickets.create')!;
    const created = (await createTool.execute({ subject: 'VPN access for new hire' })) as {
      id: string;
      status: string;
    };
    expect(created.status).toBe('open');

    const listTool = registry.get('tickets.list')!;
    const listed = (await listTool.execute({})) as unknown[];
    expect(listed).toHaveLength(1);
  });

  it('rejects duplicate registration', () => {
    const registry = new ToolRegistry();
    registerTicketTools(registry);
    expect(() => registerTicketTools(registry)).toThrow(/already registered/);
  });
});