# Spec 000 — RAG pipeline (capability C1)

Status: implemented (Phase 1); updated 2026-12-22 for the three-mode AI
provider layer (ADR 0004). Acceptance criteria below are the checks.

## Purpose
Index company documents and answer questions from them, citing sources.
Answers never fabricate: when retrieval finds nothing above threshold, the
agent abstains.

## Interfaces
- `chunkText(text, maxChars, overlap) -> string[]`
- `VectorStore` (upsert / search) — in-memory for tests, Postgres+pgvector in production
- `answerWithCitations({question, topK, minScore}, store, embedder) -> CitedAnswer`
- `EmbeddingProvider` — local deterministic provider (default, no spend);
  real embedder option behind the same interface (pinned model ID), selected
  by env (ADR 0004: local / docker / cloud modes)
- `EMBEDDING_DIMENSIONS = 768` — code constant (not env), the one vector size
  for every mode; the hash embedder also runs at 768

## Behavior (ADR 0004)
- Embedding dimension is 768 in every mode (local hash, docker, cloud). The
  database column is `vector(768)`; there is no per-mode dimension.
- Chat and embedding endpoints are configured separately
  (`OPENAI_BASE_URL` vs `EMBEDDING_BASE_URL`); a cloud key is never sent to
  another host (`EMBEDDING_API_KEY` falls back to `OPENAI_API_KEY` only when
  the embedding URL is unset).
- Startup dimension probe: the embedder embeds one probe string at boot. A
  wrong-size vector fails startup loudly (model named, expected vs actual).
  An unreachable server does not block startup: the API boots with a warning
  and the RAG endpoints (upload, ask) return 503 "AI service unavailable"
  until the server answers. No silent fallback to the hash embedder.
- Embedding-space guard: every chunk stores its `embedding_model` (the
  embedder's `name`); retrieval ignores chunks from a different embedder;
  startup logs the count of chunks needing re-embed.
- Retrieval thresholds are per-embedder (embedder property, no env override):
  hash and real-model score ranges differ.
- Cost observability carries a pricing marker (plan 3f / AC6): audit/usage
  metadata records `pricing: 'none'` when no provider reported usage (local
  or docker mode — zero cost is structural, not measured) and
  `pricing: 'reported'` when a provider reported usage/cost. No pricing
  table exists; the marker only says whether a report arrived.

## Acceptance criteria
- Given a document indexed, when a question matches its content, then the
  answer cites the source document (test: `rag.test.ts` "answers with citations").
- Given a question with no matching content, then the answer abstains and
  returns zero citations (test: `rag.test.ts` "abstains when nothing matches").
- Given long text, then chunking keeps all content with overlap
  (test: `rag.test.ts` chunking).
- Given the hash embedder at 768 dims, then vectors are 768-dim and
  L2-normalized (test: `llm.test.ts`).
- Given a startup probe whose embedder returns a wrong-size vector, then
  startup fails with an error naming the model, expected and actual sizes
  (test: `llm.test.ts`).
- Given an unreachable embedding server at startup, then the API still
  starts and upload/ask return 503 until it answers (test: `llm.test.ts`).
- Given chunks stored by a different embedder, then retrieval ignores them
  (test: `llm.test.ts`, embedding-space guard).

## Out of scope (later phases)
- LLM-composed answers: implemented behind the seam (roadmap Step 4); model
  selection/quality work continues per ADR 0004.
- Retrieval eval recall@5 ≥ 0.8 harness at per-embedder thresholds
  (plan branch c).