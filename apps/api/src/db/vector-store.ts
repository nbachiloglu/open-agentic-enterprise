import type { Pool } from 'pg';
import type { Chunk } from '@relay/shared';
import type { VectorStore } from '@relay/agents';
import { getDb, getPoolClient, type Db } from './client.js';
import { chunks, documents } from './schema.js';

/**
 * PgVectorStore (ADR 0002, spec 001): the VectorStore contract backed by
 * Postgres + pgvector. Replaces InMemoryVectorStore in the API; data
 * survives restarts. Search uses pgvector cosine distance (<=>).
 */
export class PgVectorStore implements VectorStore {
  private readonly db: Db;
  private readonly pool: Pool;

  constructor(db: Db = getDb(), pool: Pool = getPoolClient()) {
    this.db = db;
    this.pool = pool;
  }

  async upsert(rows: Array<Chunk & { embedding: number[] }>): Promise<void> {
    if (rows.length === 0) return;
    // Ensure parent documents exist (upload creates them in the same call).
    const docIds = [...new Set(rows.map((r) => r.documentId))];
    for (const documentId of docIds) {
      const title = rows.find((r) => r.documentId === documentId)?.documentTitle ?? 'untitled';
      await this.db
        .insert(documents)
        .values({ id: documentId, title })
        .onConflictDoNothing();
    }
    await this.db.insert(chunks).values(
      rows.map((r) => ({
        id: r.id,
        documentId: r.documentId,
        documentTitle: r.documentTitle,
        text: r.text,
        ordinal: r.ordinal,
        embedding: r.embedding,
      })),
    );
  }

  async search(
    queryEmbedding: number[],
    topK: number,
  ): Promise<Array<{ chunk: Chunk; score: number }>> {
    // Parameterized SQL (security posture): the vector is bound as a
    // parameter via pg's $n placeholders, never interpolated into the
    // statement text. Runs on the raw pool to avoid drizzle's SQL typing.
    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const result = await this.pool.query(
      `SELECT id, document_id, document_title, text, ordinal,
              1 - (embedding <=> $1::vector) AS score
       FROM chunks
       ORDER BY embedding <=> $1::vector
       LIMIT $2`,
      [vectorLiteral, topK],
    );
    return result.rows.map((row) => ({
      chunk: {
        id: String(row['id']),
        documentId: String(row['document_id']),
        documentTitle: String(row['document_title']),
        text: String(row['text']),
        ordinal: Number(row['ordinal']),
      },
      score: Number(row['score']),
    }));
  }
}

/** Count stored chunks (used by tests and the health endpoint). */
export async function countChunks(): Promise<number> {
  const rows = await getDb().select({ id: chunks.id }).from(chunks);
  return rows.length;
}