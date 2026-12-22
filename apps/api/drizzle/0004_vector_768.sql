-- 0004_vector_768.sql — vector(256) -> vector(768) + chunks.embedding_model
--
-- ADR 0004 (three-mode AI provider layer): 768 is the one embedding
-- dimension for every mode (local hash, docker, cloud); the hash embedder
-- also runs at 768, so the schema has one column size and switching modes
-- needs no second migration. EMBEDDING_DIMENSIONS is a code constant in
-- packages/agents (not env), so this migration is reproducible.
--
-- Embedding-space guard: same size does not mean same space — hash and bge
-- vectors both fit vector(768) but are not comparable. Every chunk stores
-- its embedding_model (the embedder's `name`); retrieval filters to the
-- active embedder, so switching modes never mixes vector spaces silently.
--
-- DEV DATA POLICY (approved 2026-12-22, dev data only — GATED migration):
-- existing chunks hold 256-dim vectors from the old hash embedder and
-- cannot be re-shaped into 768-dim vectors of the same space, so all
-- documents are deleted together with their chunks (cascade). Uploaded
-- documents without chunks are unfindable, so keeping orphan documents was
-- rejected; the seed script (apps/api/scripts/seed-demo.ts) re-creates the
-- demo corpus. Never run this against production data.

DROP INDEX IF EXISTS chunks_embedding_idx;--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "embedding" TYPE vector(768);--> statement-breakpoint
ALTER TABLE "chunks" ADD COLUMN "embedding_model" text NOT NULL DEFAULT 'local-hash';--> statement-breakpoint
CREATE INDEX chunks_embedding_idx ON "chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
DELETE FROM "documents";--> statement-breakpoint
CREATE INDEX chunks_embedding_model_idx ON "chunks" ("embedding_model");