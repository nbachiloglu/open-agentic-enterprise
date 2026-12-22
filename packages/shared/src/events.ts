import { z } from 'zod';

/**
 * Event contracts between components. Every event carries an id and a schema
 * version; consumers are idempotent (architecture module).
 */

export const eventEnvelope = <T extends z.ZodTypeAny>(payload: T) =>
  z.object({
    id: z.string().uuid(),
    schemaVersion: z.literal(1),
    occurredAt: z.string().datetime(),
    payload,
  });

export const DocumentIndexedEvent = eventEnvelope(
  z.object({
    documentId: z.string().uuid(),
    chunkCount: z.number().int().nonnegative(),
  }),
);
export type DocumentIndexedEvent = z.infer<typeof DocumentIndexedEvent>;

export const ApprovalRequestedEvent = eventEnvelope(
  z.object({
    approvalId: z.string().uuid(),
    actionType: z.string(),
    requestedBy: z.string(),
  }),
);
export type ApprovalRequestedEvent = z.infer<typeof ApprovalRequestedEvent>;