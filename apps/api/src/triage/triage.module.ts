import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  DEFAULT_CONFIDENCE_THRESHOLD,
  LexicalClassifier,
  triageItem,
} from '@relay/agents';
import type { AuditEvent, AuditLog } from '@relay/agents';
import type { InboxItem, TriageItem, TriageResult } from '@relay/shared';
import { ToolRegistry } from '@relay/tools';
import { RolesGuard, RequireRoles, CurrentUser, type Session } from '../auth/auth.module.js';
import { PgAuditLog, PgInboxStore } from '../db/adapters.js';

/**
 * Triage module (spec 002, capability C2).
 *
 * Ingest: POST /api/triage/items classifies an item with the deterministic
 * lexical classifier. Below-threshold confidence lands in the human inbox
 * (PgInboxStore) and is audited; at-or-above-threshold items are routed
 * (Phase 4 executes approved actions) and never enter the inbox.
 *
 * Connector: MCP-shaped tools `tickets.list` (read) and `tickets.create`
 * (write) are registered in a ToolRegistry over an in-memory ticket store;
 * the official MCP SDK wrapper swaps in when a real system connects.
 */

// ---------------------------------------------------------------------------
// Ports (in-memory implementations for tests; Postgres in production)
// ---------------------------------------------------------------------------

export interface InboxStore {
  add(item: {
    itemId: string;
    category: TriageResult['category'];
    confidence: number;
    text: string;
  }): Promise<InboxItem>;
  listOpen(): Promise<InboxItem[]>;
  resolve(id: string, by: string): Promise<boolean>;
}

export class InMemoryInboxStore implements InboxStore {
  private items: InboxItem[] = [];

  async add(item: {
    itemId: string;
    category: TriageResult['category'];
    confidence: number;
    text: string;
  }): Promise<InboxItem> {
    const entry: InboxItem = {
      id: randomUUID(),
      itemId: item.itemId,
      category: item.category,
      confidence: item.confidence,
      text: item.text,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.items.push(entry);
    return entry;
  }

  async listOpen(): Promise<InboxItem[]> {
    return this.items.filter((i) => i.status === 'open');
  }

  async resolve(id: string, by: string): Promise<boolean> {
    const entry = this.items.find((i) => i.id === id);
    if (!entry || entry.status === 'resolved') return false;
    entry.status = 'resolved';
    entry.resolvedAt = new Date().toISOString();
    entry.resolvedBy = by;
    return true;
  }
}

export class InMemoryAuditLog implements AuditLog {
  events: AuditEvent[] = [];

  async append(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }

  async list(runId: string): Promise<AuditEvent[]> {
    return this.events.filter((e) => e.runId === runId);
  }
}

// ---------------------------------------------------------------------------
// Connector: in-memory ticket store behind MCP-shaped tools (spec 002)
// ---------------------------------------------------------------------------

export interface Ticket {
  id: string;
  subject: string;
  status: 'open' | 'closed';
}

export class InMemoryTicketStore {
  private tickets: Ticket[] = [];

  list(): Ticket[] {
    return [...this.tickets];
  }

  create(subject: string): Ticket {
    const ticket: Ticket = { id: randomUUID(), subject, status: 'open' };
    this.tickets.push(ticket);
    return ticket;
  }
}

/** Register the connector tools in a registry (spec 002 AC 4). */
export function registerTicketTools(
  registry: ToolRegistry,
  store: InMemoryTicketStore = new InMemoryTicketStore(),
): void {
  registry.register({
    name: 'tickets.list',
    description: 'List tickets in the connected ticketing system.',
    inputSchema: z.object({}),
    effect: 'read',
    execute: async () => store.list(),
  });
  registry.register({
    name: 'tickets.create',
    description: 'Create a ticket in the connected ticketing system.',
    inputSchema: z.object({ subject: z.string().min(1).max(500) }),
    effect: 'write',
    execute: async (input: { subject: string }) => store.create(input.subject),
  });
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export const INBOX = 'relay:inbox';
export const AUDIT = 'relay:audit';

@Injectable()
export class TriageService {
  private readonly classifier = new LexicalClassifier();

  constructor(
    @Inject(INBOX) private readonly inbox: InboxStore,
    @Inject(AUDIT) private readonly audit: AuditLog,
  ) {}

  /** Classify one item; below threshold it lands in the inbox, else routed. */
  async ingest(input: { source: string; text: string }): Promise<TriageResult & { inboxId?: string }> {
    const item: TriageItem = { id: randomUUID(), source: input.source, text: input.text };
    const result = triageItem(item, {
      classifier: this.classifier,
      threshold: DEFAULT_CONFIDENCE_THRESHOLD,
    });

    await this.audit.append({
      id: randomUUID(),
      runId: item.id,
      event: 'triage.classified',
      at: new Date().toISOString(),
      detail: { category: result.category, confidence: result.confidence, needsHuman: result.needsHuman },
    });

    if (result.needsHuman) {
      const inboxItem = await this.inbox.add({
        itemId: item.id,
        category: result.category,
        confidence: result.confidence,
        text: item.text,
      });
      await this.audit.append({
        id: randomUUID(),
        runId: item.id,
        event: 'inbox.item-added',
        at: new Date().toISOString(),
        detail: { inboxId: inboxItem.id },
      });
      return { ...result, inboxId: inboxItem.id };
    }

    // Auto-routed: Phase 4 executes approved actions. Not in the inbox.
    return result;
  }

  async listInbox(): Promise<InboxItem[]> {
    return this.inbox.listOpen();
  }

  async resolveInbox(id: string, by: string): Promise<boolean> {
    const resolved = await this.inbox.resolve(id, by);
    if (resolved) {
      await this.audit.append({
        id: randomUUID(),
        runId: id,
        event: 'inbox.item-resolved',
        at: new Date().toISOString(),
        detail: { resolvedBy: by },
      });
    }
    return resolved;
  }
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

const IngestSchema = z.object({
  source: z.string().min(1).max(100),
  text: z.string().min(1).max(10_000),
});

@Controller()
export class TriageController {
  constructor(@Inject(TriageService) private readonly triage: TriageService) {}

  @Post('triage/items')
  @RequireRoles('admin', 'approver', 'member')
  async ingest(@Body() body: unknown): Promise<TriageResult & { inboxId?: string } | { error: string }> {
    const parsed = IngestSchema.safeParse(body);
    if (!parsed.success) {
      return { error: 'invalid triage item' };
    }
    return this.triage.ingest(parsed.data);
  }

  @Get('inbox')
  @RequireRoles('admin', 'approver')
  async listInbox(): Promise<InboxItem[]> {
    return this.triage.listInbox();
  }

  @Post('inbox/:id/resolve')
  @RequireRoles('admin', 'approver')
  async resolve(
    @Param('id') id: string,
    @CurrentUser() user: Session | undefined,
  ): Promise<{ ok: true } | { error: string }> {
    const resolved = await this.triage.resolveInbox(id, user?.email ?? 'unknown');
    if (!resolved) {
      throw new NotFoundException('inbox item not found');
    }
    return { ok: true };
  }
}

// ---------------------------------------------------------------------------
// Module
// ---------------------------------------------------------------------------

@Module({
  controllers: [TriageController],
  providers: [
    TriageService,
    { provide: INBOX, useClass: PgInboxStore },
    { provide: AUDIT, useClass: PgAuditLog },
  ],
  exports: [TriageService],
})
export class TriageModule {}