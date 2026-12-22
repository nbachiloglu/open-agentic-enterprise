# ADR 0003 — Deterministic local embeddings for Phase 1

- Context: the Phase 1 vertical slice must run end-to-end with zero spend and
  no API keys (PROJECT.md gate: no spend without approval). A real embedding
  model costs money per call and needs a provider decision.
- Decision: ship a deterministic hashing embedding provider so the RAG
  pipeline (chunk -> embed -> store -> retrieve -> cite) is fully testable
  offline. It is explicitly NOT semantic; the spec labels it a stand-in.
- Alternatives: free-tier API embeddings (rejected: network dependency in
  tests, deterministic requirement); Ollama local model (deferred: heavier
  setup, revisit in Phase 2 with user approval).
- Consequences: retrieval quality is lexical-ish until Phase 2; the
  `EmbeddingProvider` interface keeps the swap cheap; recall@5 eval (Phase 6)
  is the gate for replacing it.
- Check: `packages/agents/src/embeddings.ts` + `rag.test.ts`.
- Status: accepted (2026-12-21)