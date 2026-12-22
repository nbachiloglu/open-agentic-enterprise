# ADR 0004 — Three-mode AI provider layer (local / docker / cloud)

- Context: the user-run llama.cpp server (host :5001) serves chat completions
  only — it has no embeddings endpoint, so the RAG pipeline cannot use it for
  retrieval. The portfolio needs a one-command demo: `docker compose --profile
  models up -d` brings up Postgres + Redis + a chat-model server + an embedding
  server, and the app points at them through the existing OpenAI-compatible
  seam (`packages/agents/src/llm.ts`). The deterministic default path (no
  provider env: hash embedder, no composer, no spend) must stay intact for
  tests, CI and offline reviewers.
- Decision: a three-mode provider layer, selected by env at startup:
  - `local` (default): `LLM_PROVIDER` unset/`local`/`hash` — hash embedder
    (now 768-dim), no composer, no network, no spend.
  - `docker`: `LLM_PROVIDER=openai` with `OPENAI_BASE_URL`/`EMBEDDING_BASE_URL`
    pointing at loopback compose services — zero cost, one-command demo.
  - `cloud`: `LLM_PROVIDER=openai` with a real base URL + key — spend gated
    (PROJECT.md).
  Chat and embedding endpoints are separate env vars (`OPENAI_BASE_URL` vs
  `EMBEDDING_BASE_URL`, plus optional `EMBEDDING_API_KEY`), so sources can be
  mixed (e.g. host chat model + container embeddings). A cloud key never
  reaches another host: `EMBEDDING_API_KEY` falls back to `OPENAI_API_KEY`
  only when `EMBEDDING_BASE_URL` is unset (same endpoint).
  Embedding dimension is one code constant (`EMBEDDING_DIMENSIONS = 768`
  exported from `packages/agents`), used for every mode — the hash embedder
  also runs at 768 — so the database has one column size and switching modes
  needs no second migration. Most cloud embedding models do not return 768 by
  default (e.g. OpenAI `text-embedding-3-small` returns 1536 unless the
  request sets `dimensions`); cloud mode must send `dimensions: 768` or use a
  768-dim model, otherwise the startup probe stops the API, by design.
  A startup dimension check probes the embedder at boot: a wrong-size vector
  fails startup loudly (misconfiguration shows at boot, not at first upload);
  an unreachable server does NOT block startup — the API boots, logs a warning,
  and the RAG endpoints return 503 until the server answers (llm-agents rule:
  the product works without the AI feature). No silent fallback to the hash
  embedder: its vectors are a different space and would corrupt retrieval.
  Embedding-space guard: same size does not mean same space — every chunk
  stores its `embedding_model` (the embedder's `name`), retrieval filters to
  the active embedder, and startup logs the count of chunks from another
  embedder ("re-embed required: N chunks from local-hash").
  Retrieval thresholds become per-embedder (embedder property, no env
  override): hash and bge score ranges differ; one shared threshold would
  break the other mode.
- Alternatives:
  - Status quo (user-run llama.cpp for chat, hash embedder for retrieval):
    rejected — no embeddings endpoint, and the demo is not one command.
  - Hosted-only (cloud providers, no local/docker mode): rejected — breaks the
    zero-spend default and the offline/CI path.
  - Do nothing: rejected — the portfolio demo requirement stands.
- Consequences: a destructive migration vector(256) -> vector(768) with an
  `embedding_model` column (dev data only: documents cascade-deleted with
  their chunks; the seed script re-creates everything); retrieval thresholds
  need retuning per embedder with eval evidence; cold-start prediction < 2 min
  warm (bind-mounted, sha256-verified model fetch); the startup probe and the
  embedding-space guard add boot-time checks.
- Check: compose healthchecks on both model servers + the retrieval eval test
  (`rag.eval.test.ts`, recall@5 >= 0.8 at the per-embedder thresholds);
  startup dimension probe tests in `llm.test.ts`.
- Status: accepted (2026-12-22)

## Scope note (relationship to ADR 0003)
This ADR EXTENDS ADR 0003, it does not supersede it. The hash embedder
remains the default provider (no env = local mode, no spend, deterministic).
What changes: the hash embedder's dimension is 768 instead of 256 (one schema
size for all modes), so its vectors and therefore retrieval scores shift
slightly; the "byte-for-byte unchanged" claim from ADR 0003's scope note no
longer holds — the abstain behavior is verified at 768 dims instead (plan AC2,
revised). The provider seam from D-20261222-llm-provider-seam is unchanged in
shape: same `EmbeddingProvider` interface, same env-driven selection, now with
separate chat/embedding endpoints.