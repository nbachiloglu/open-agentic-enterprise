# Spec 000 — RAG pipeline (capability C1)

Status: implemented (Phase 1). Acceptance criteria below are the checks.

## Purpose
Index company documents and answer questions from them, citing sources.
Answers never fabricate: when retrieval finds nothing above threshold, the
agent abstains.

## Interfaces
- `chunkText(text, maxChars, overlap) -> string[]`
- `VectorStore` (upsert / search) — in-memory for tests, Postgres+pgvector in production
- `answerWithCitations({question, topK, minScore}, store, embedder) -> CitedAnswer`
- `EmbeddingProvider` — local deterministic provider (Phase 1, no spend);
  real provider replaces it behind the same interface (pinned model ID)

## Acceptance criteria
- Given a document indexed, when a question matches its content, then the
  answer cites the source document (test: `rag.test.ts` "answers with citations").
- Given a question with no matching content, then the answer abstains and
  returns zero citations (test: `rag.test.ts` "abstains when nothing matches").
- Given long text, then chunking keeps all content with overlap
  (test: `rag.test.ts` chunking).

## Out of scope (later phases)
- Real embedding model (Phase 2, needs provider approval — spend gate).
- LLM-composed answers (Phase 2).
- Retrieval eval recall@5 ≥ 0.8 harness (Phase 6).