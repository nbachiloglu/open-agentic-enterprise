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

## Scope note (2026-12-22, roadmap Step 4)
The hash embedder remains the **default** provider: with `LLM_PROVIDER`
unset (or `local`/`hash`), behavior is byte-for-byte unchanged — no network,
no spend, deterministic tests. A provider seam now exists
(`packages/agents/src/llm.ts`): when `LLM_PROVIDER=openai`, an
OpenAI-compatible embedding provider and a citation-bound model composer are
selected at startup (env: `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `LLM_MODEL`).
The model path still abstains when retrieval returns nothing and can only
cite retrieved chunks. This note extends the decision; it does not supersede
it (see DECISIONS.md D-20261222-llm-provider-seam).