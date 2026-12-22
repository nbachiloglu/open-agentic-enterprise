import {
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  customType,
} from 'drizzle-orm/pg-core';
import { EMBEDDING_DIMENSIONS } from '@relay/agents';

/**
 * Drizzle schema (ADR 0002): PostgreSQL 16 + pgvector is the single store.
 * Tables: documents, chunks (with vector column), runs (checkpoints),
 * audit_log (append-only), dead_letters.
 */

// pgvector column type. Drizzle has no built-in vector type; we declare it
// with the shared dimension constant (EMBEDDING_DIMENSIONS = 768, ADR 0004:
// one size for every mode — local hash, docker and cloud). No process.env
// read here: the DB column cannot follow an env var and drizzle-kit generate
// must be reproducible.
export { EMBEDDING_DIMENSIONS };

const vector = customType<{ data: number[]; driverData: string }>({
  dataType() {
    return `vector(${EMBEDDING_DIMENSIONS})`;
  },
  toDriver(value: number[]): string {
    return `[${value.join(',')}]`;
  },
  fromDriver(value: string): number[] {
    return value.slice(1, -1).split(',').map(Number);
  },
});

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey(),
  title: varchar('title', { length: 200 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const chunks = pgTable('chunks', {
  id: uuid('id').primaryKey(),
  documentId: uuid('document_id')
    .notNull()
    .references(() => documents.id, { onDelete: 'cascade' }),
  documentTitle: varchar('document_title', { length: 200 }).notNull(),
  text: text('text').notNull(),
  ordinal: integer('ordinal').notNull(),
  embedding: vector('embedding'),
  /**
   * Embedding-space guard (ADR 0004): the embedder's `name` that produced
   * this vector (e.g. 'local-hash', 'openai:bge-base-en-v1.5'). Retrieval
   * filters to the active embedder; same size does not mean same space.
   */
  embeddingModel: text('embedding_model').notNull(),
});

export const runs = pgTable('runs', {
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  status: varchar('status', { length: 20 }).notNull(),
  /** Serializable orchestrator checkpoint (spec 001). */
  checkpoint: jsonb('checkpoint').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey(),
  runId: uuid('run_id').notNull(),
  event: varchar('event', { length: 60 }).notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  detail: jsonb('detail').notNull(),
});

export const deadLetters = pgTable('dead_letters', {
  id: uuid('id').primaryKey(),
  runId: uuid('run_id').notNull(),
  error: text('error').notNull(),
  checkpoint: jsonb('checkpoint').notNull(),
  parkedAt: timestamp('parked_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Human inbox (spec 002): agent-proposed items awaiting a human decision. */
export const inbox = pgTable('inbox', {
  id: uuid('id').primaryKey(),
  itemId: uuid('item_id').notNull(),
  category: varchar('category', { length: 30 }).notNull(),
  confidence: doublePrecision('confidence').notNull(),
  text: text('text').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('open'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedBy: varchar('resolved_by', { length: 100 }),
});

/** Approval requests (spec 003): agent-proposed actions awaiting a human. */
export const approvals = pgTable('approvals', {
  id: uuid('id').primaryKey(),
  itemId: uuid('item_id').notNull(),
  toolName: varchar('tool_name', { length: 100 }).notNull(),
  input: jsonb('input').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedBy: varchar('decided_by', { length: 100 }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  executedAt: timestamp('executed_at', { withTimezone: true }),
});