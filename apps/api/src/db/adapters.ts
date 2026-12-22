import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type {
  AuditEvent,
  AuditLog,
  Checkpoint,
  CheckpointStore,
  DeadLetterQueue,
  ParkedRun,
} from '@relay/agents';
import type { InboxItem, TriageCategory } from '@relay/shared';
import { getDb, type Db } from './client.js';
import { auditLog, deadLetters, inbox, runs } from './schema.js';

/**
 * Postgres adapters for the orchestrator ports (spec 001): checkpoints in
 * `runs`, append-only `audit_log`, dead-letter rows in `dead_letters`.
 * In-memory implementations stay for tests; these are the production ones.
 */

export class PgCheckpointStore implements CheckpointStore {
  private readonly db: Db;

  constructor(db: Db = getDb()) {
    this.db = db;
  }

  async save(cp: Checkpoint): Promise<void> {
    await this.db
      .insert(runs)
      .values({
        id: cp.runId,
        name: cp.plan.name,
        status: cp.status,
        checkpoint: cp,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: runs.id,
        set: {
          status: cp.status,
          checkpoint: cp,
          updatedAt: new Date(),
        },
      });
  }

  async load(runId: string): Promise<Checkpoint | undefined> {
    const rows = await this.db.select().from(runs).where(eq(runs.id, runId));
    const row = rows[0];
    return row ? (row.checkpoint as Checkpoint) : undefined;
  }
}

export class PgAuditLog implements AuditLog {
  private readonly db: Db;

  constructor(db: Db = getDb()) {
    this.db = db;
  }

  async append(event: AuditEvent): Promise<void> {
    await this.db.insert(auditLog).values({
      id: event.id || randomUUID(),
      runId: event.runId,
      event: event.event,
      at: new Date(event.at),
      detail: event.detail,
    });
  }

  async list(runId: string): Promise<AuditEvent[]> {
    const rows = await this.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.runId, runId))
      .orderBy(auditLog.at);
    return rows.map((row) => ({
      id: row.id,
      runId: row.runId,
      event: row.event,
      at: row.at.toISOString(),
      detail: row.detail as Record<string, unknown>,
    }));
  }
}

export class PgDeadLetterQueue implements DeadLetterQueue {
  private readonly db: Db;

  constructor(db: Db = getDb()) {
    this.db = db;
  }

  async park(entry: ParkedRun): Promise<void> {
    await this.db.insert(deadLetters).values({
      id: randomUUID(),
      runId: entry.runId,
      error: entry.error,
      checkpoint: entry.checkpoint,
    });
  }

  async list(): Promise<ParkedRun[]> {
    const rows = await this.db.select().from(deadLetters).orderBy(deadLetters.parkedAt);
    return rows.map((row) => ({
      runId: row.runId,
      plan: (row.checkpoint as Checkpoint).plan,
      checkpoint: row.checkpoint as Checkpoint,
      error: row.error,
      parkedAt: row.parkedAt.toISOString(),
    }));
  }
}

/** Human inbox store (spec 002). Agents add; only humans resolve. */
export class PgInboxStore {
  private readonly db: Db;

  constructor(db: Db = getDb()) {
    this.db = db;
  }

  async add(item: {
    itemId: string;
    category: TriageCategory;
    confidence: number;
    text: string;
  }): Promise<InboxItem> {
    const id = randomUUID();
    const now = new Date();
    await this.db.insert(inbox).values({
      id,
      itemId: item.itemId,
      category: item.category,
      confidence: item.confidence,
      text: item.text,
      status: 'open',
      createdAt: now,
    });
    return {
      id,
      itemId: item.itemId,
      category: item.category,
      confidence: item.confidence,
      text: item.text,
      status: 'open',
      createdAt: now.toISOString(),
    };
  }

  async listOpen(): Promise<InboxItem[]> {
    const rows = await this.db
      .select()
      .from(inbox)
      .where(eq(inbox.status, 'open'))
      .orderBy(asc(inbox.createdAt));
    return rows.map((row) => ({
      id: row.id,
      itemId: row.itemId,
      category: row.category as TriageCategory,
      confidence: row.confidence,
      text: row.text,
      status: 'open',
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async resolve(id: string, by: string): Promise<boolean> {
    const result = await this.db
      .update(inbox)
      .set({ status: 'resolved', resolvedAt: new Date(), resolvedBy: by })
      .where(eq(inbox.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }
}