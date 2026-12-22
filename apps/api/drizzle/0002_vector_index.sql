CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON "chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS audit_log_run_id_idx ON "audit_log" ("run_id");