/**
 * Smoke check (spec 001 AC 5): PgVectorStore round-trip against the local
 * Postgres. Run with: pnpm --filter @relay/api exec tsx scripts/smoke-pg.ts
 * Requires DATABASE_URL and the docker compose services to be up.
 */
import { randomUUID } from 'node:crypto';
import { PgVectorStore } from '../src/db/vector-store.js';
import { LocalHashEmbeddingProvider } from '@relay/agents';
import { closeDb } from '../src/db/client.js';

async function main(): Promise<void> {
  const store = new PgVectorStore();
  const embedder = new LocalHashEmbeddingProvider();
  const docId = randomUUID();
  const text =
    'Relay is an agentic back-office copilot for mid-size companies. ' +
    'It triages requests and answers questions from company documents.';
  const emb = await embedder.embed([text]);
  await store.upsert([
    {
      id: randomUUID(),
      documentId: docId,
      documentTitle: 'Relay overview',
      text,
      ordinal: 0,
      embedding: emb[0] ?? [],
      embeddingModel: embedder.name,
    },
  ]);
  const qEmb = await embedder.embed(['What is Relay?']);
  const hits = await store.search(qEmb[0] ?? [], 3, embedder.name);
  console.log(
    `smoke-pg: hits=${hits.length} topScore=${hits[0]?.score?.toFixed(3)} title=${hits[0]?.chunk?.documentTitle}`,
  );
  if (hits.length === 0) {
    throw new Error('smoke-pg: expected at least one hit');
  }
  await closeDb();
}

void main();