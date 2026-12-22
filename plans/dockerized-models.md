# Plan — Dockerized model serving + three-mode AI provider layer

Status: approved (2026-12-22). Both gates confirmed by the user: (1) architecture as
fixed below (three-mode provider layer), (2) destructive migration, dev data only
(documents+chunks cascade-deleted; seed re-creates). Threshold mechanism decided:
embedder property (no env override). Orchestrator executes branches a→b→c (+d
independent) with fresh-context sub-agents, reviewing/validating each before merge.
Quality bar: ISO/IEC/IEEE 25010 (quality in use), ISO/IEC 27001-aligned security
posture, ISO 9001 process discipline (specs, ADRs, evals as records).

Branches (split per review — no single PR over ~400 changed lines):
- `feat/ai-provider-config` — ADR 0004, spec update, config split, 768 migration (3a–3c)
- `feat/docker-model-services` — compose services + model download (3d)
- `feat/rag-eval-thresholds` — eval, per-embedder thresholds, README (3e, 3g)
- `feat/usage-pricing-marker` — pricing marker observability (3f), separate small branch

Rules: `.agents/PROJECT.md` + active modules (containers-docker, llm-agents, database, architecture).
Orchestration: sub-agents implement per branch; orchestrator reviews (diff + typecheck +
tests + live smoke) before each merge into `develop`.

## 1. Goal

Relay runs fully self-contained: `docker compose --profile models up -d` brings up
Postgres + Redis + a chat-model server + an embedding server; the app points at them
through the existing OpenAI-compatible seam (`packages/agents/src/llm.ts`). Cloud
providers remain a config-only option (same seam, real base URL + key). The default
path (no provider env) stays deterministic on the hash embedder (ADR 0003).

## 2. Modes (the decision matrix)

| Mode | Trigger | Models | Cost | Used by |
|------|---------|--------|------|---------|
| `local` (default) | `LLM_PROVIDER` unset/`local`/`hash` | hash embedder (768-dim), no composer | 0 | tests, CI, offline reviewers |
| `docker` | `LLM_PROVIDER=openai` + `OPENAI_BASE_URL=http://127.0.0.1:8081/v1` + `EMBEDDING_BASE_URL=http://127.0.0.1:8082/v1` | Qwen GGUF (chat) + bge-base-en-v1.5 (embeddings, 768-dim) | 0 | one-command portfolio demo |
| `cloud` | `LLM_PROVIDER=openai` + real base URL (+ optional `EMBEDDING_BASE_URL`) + key | provider models | spend (gated) | production-like use |

Sources can be mixed: e.g. the user's Qwen4 on host :5001 for chat with container
embeddings on :8082 — expressible because chat and embedding URLs are separate env vars.

Cost semantics: with no cloud provider selected, recorded cost is 0 and the audit
metadata carries `pricing: 'none'` (branch d), so "free by design" is distinguishable
from "priced but unreported".

## 3. Tasks

### Branch a — `feat/ai-provider-config` (3a–3c)

#### 3a. ADR 0004 + spec update + DECISIONS.md (docs first)
- `docs/adr/0004-ai-provider-layer.md`: context (user-run llama.cpp lacks embeddings;
  portfolio needs one-command demo), decision (three-mode provider layer; docker
  profile; cloud opt-in with spend gate; separate chat/embedding URLs; 768 dims for
  all modes), alternatives (status quo, hosted-only, do-nothing), consequences
  (migration, per-embedder thresholds, cold-start prediction), `Check:` line
  (compose healthchecks + eval test), scope note on ADR 0003.
  Cloud embedding dimensions: most cloud embedding models do not return 768 by
  default (e.g. OpenAI `text-embedding-3-small` returns 1536 unless the request sets
  `dimensions`). Cloud mode must either send `dimensions: 768` or use a 768-dim
  model; otherwise the startup dimension check (3b) stops the API, by design.
- `specs/000-rag-pipeline/spec.md`: update with the behavior change (R7 hard rule):
  768 dimensions, real embedder option, per-embedder retrieval thresholds.
- `DECISIONS.md`: one line `D-20261222-ai-provider-layer`.
- Check: pre-commit hook passes; no secrets.

#### 3b. Config split: separate chat/embedding URLs + dimensions
- `packages/agents/src/llm.ts`:
  - `readLlmConfig` reads `EMBEDDING_BASE_URL` (falls back to `OPENAI_BASE_URL` when
    unset) and optional `EMBEDDING_API_KEY`. Key fallback rule: `EMBEDDING_API_KEY`
    falls back to `OPENAI_API_KEY` **only when `EMBEDDING_BASE_URL` is also unset**
    (same endpoint). When the embedding URL points elsewhere and no embedding key is
    set, no chat key is sent there (local fallback key only), so a cloud key never
    reaches another host.
  - `selectProviders` builds the embedding client against `EMBEDDING_BASE_URL` and the
    chat client against `OPENAI_BASE_URL` — two independent endpoints.
- Embedding dimension is a **code constant, not env**: `EMBEDDING_DIMENSIONS = 768`
  exported once from `packages/agents` and imported by `apps/api/src/db/schema.ts`
  for the Drizzle `vector(N)` type. No `process.env` read in the schema: the DB
  column cannot follow an env var, and `drizzle-kit generate` must be reproducible.
  There is no `EMBEDDING_DIMENSIONS` env var.
- Startup dimension check: when the API boots, the selected embedder embeds one probe
  string; if the vector length differs from the constant, startup fails loudly with
  a message naming the model, expected and actual sizes (misconfiguration shows at
  boot, not at the first upload). Per-call length validation stays as a backstop.
  Unreachable server ≠ misconfiguration: if the probe fails on network/timeout, the
  API still starts (llm-agents rule: the product works without the AI feature),
  logs a warning, and the RAG endpoints (upload, ask) return a clear 503 "AI
  service unavailable" until the server answers. No silent fallback to the hash
  embedder (its vectors are a different space and would corrupt retrieval).
- `packages/agents/src/embeddings.ts`: `LocalHashEmbeddingProvider` defaults to the
  shared constant (its constructor already accepts a dimension).
- Check: new unit tests — (i) chat and embeddings reach different URLs (fake fetch
  records both base URLs), (ii) `EMBEDDING_BASE_URL` fallback to `OPENAI_BASE_URL`,
  (iii) key fallback: chat key reused when the embedding URL is unset, and **not**
  sent when `EMBEDDING_BASE_URL` points elsewhere (fake fetch records the
  Authorization header), (iv) hash provider at 768 dims produces 768-dim
  L2-normalized vectors, (v) startup probe with a wrong-size embedder fails with the
  named error, (vi) startup probe against an unreachable server starts the API and
  upload/ask return 503, (vii) retrieval ignores chunks whose `embedding_model`
  differs from the active embedder (3c). Existing agents tests pass (hash mode
  verified at 768 — see AC2 revision).

#### 3c. Drizzle migration: vector(256) → vector(768), all modes (GATED — destructive)
- **768 for every mode**: the database has one column with one fixed size; the hash
  embedder also runs at 768 so local and docker/cloud share one schema. No per-mode
  dimension, no second migration when switching modes.
- New migration `apps/api/drizzle/0004_vector_768.sql`: drop the HNSW index,
  `ALTER TABLE chunks ALTER COLUMN embedding TYPE vector(768)`, recreate index, and
  add `chunks.embedding_model text not null` (the embedder's `name`, e.g.
  `local-hash` or `openai:bge-base-en-v1.5`).
- Embedding-space guard: same size does not mean same space — hash and bge vectors
  both fit `vector(768)` but are not comparable. Every chunk stores its
  `embedding_model`; retrieval filters to the active embedder's name; at startup the
  API logs a warning with the count of chunks from another embedder ("re-embed
  required: N chunks from local-hash"). Switching modes therefore never mixes
  vector spaces silently.
  Dev data policy (**pending user confirmation** — gate not yet approved; do not
  write "confirmed" anywhere until the user approves): delete documents together with
  their chunks (cascade) — uploaded documents without chunks are unfindable, so
  keeping orphan documents was rejected; the seed script re-creates everything.
  Documented in the migration header + README.
- `.env.example`: document `EMBEDDING_BASE_URL` and `EMBEDDING_API_KEY` for
  docker/cloud modes (spelling checked: EMBEDDING, two Ds). No dimension variable:
  768 is a code constant (3b).
- Check: migration applied on a scratch DB (compose postgres, apply, verify column
  type + empty tables); full typecheck + tests green.

### Branch b — `feat/docker-model-services` (3d)

#### 3d. Compose: model services (profile-gated) + model download
- `docker-compose.yml`: add
  - `models-fetch`: one-shot service in the same `models` profile that downloads the
    pinned model files into a **bind-mounted `./models` folder (git-ignored)** and
    verifies sha256, then exits 0. (Named-volume writes from a host script don't work;
    a bind mount keeps the one-command demo intact.)
    - Idempotent: for each pinned file, if it already exists and its sha256 matches,
      skip the download; download only missing or mismatched files (no 2 GB
      re-download on every `up`). A checksum mismatch after download exits non-zero.
    - `models/` added to `.gitignore` (not listed today) and to `.dockerignore` when
      one exists.
    - File ownership: the service runs as the host user (`user: "${UID}:${GID}"`,
      documented in `.env.example`) so files in `./models` are not root-owned.
  - `llm-server`: pinned llama.cpp server image, `--model /models/<exact-file>`,
    published as `127.0.0.1:8081:8080` (loopback only — not reachable from the
    network), healthcheck on `/health`, `depends_on: models-fetch: condition:
    service_completed_successfully`, `profiles: ["models"]`.
  - `embedding-server`: pinned image serving `bge-base-en-v1.5` (768-dim), published
    as `127.0.0.1:8082:8080`, same pattern, `profiles: ["models"]`.
  - The API runs on the host (`pnpm dev`), so `.env` uses `127.0.0.1` URLs, not
    compose service names.
  - Healthcheck tool: when pinning the llama.cpp image, confirm it contains `curl`
    or `wget` for the `/health` probe; if neither, use the image's own
    `HEALTHCHECK` or a probe that needs no extra binary. Record which in the PR.
- **Exact chat model** (pinned file, size, license, checksum recorded in the plan and
  README): **Qwen3-4B-Instruct-2507, Q4_K_M GGUF** (~2.5 GB, Apache-2.0, sha256
  pinned in `models-fetch`). License policy (user decision 2026-12-22): Relay is a
  personal project for now, so a model's license is **recorded, not a gate** —
  read it on the model card at pin time and record license + source revision +
  checksum in DECISIONS.md. Revisit only if Relay is ever used commercially.
  Fallback if it fails the eval: Qwen2.5-1.5B-Instruct or Qwen2.5-7B-Instruct.
  R8: the eval set runs before/after any model change.
- Check: `docker compose config` validates; `docker compose --profile models up -d`
  reaches healthy on both servers (live smoke: chat `/v1/chat/completions` answers on
  8081, embeddings `/v1/embeddings` returns 768-dim vectors on 8082 — separate
  servers, each answering its own endpoint); plain `docker compose up -d` still
  starts only postgres+redis.

### Branch c — `feat/rag-eval-thresholds` (3e, 3g)

#### 3e. Per-embedder retrieval thresholds + eval evidence
- `apps/api/src/documents/documents.module.ts`: the single `minScore = 0.35` becomes
  **per-embedder**: `EmbeddingProvider` gains a `minScore` property (hash keeps 0.35;
  the openai embedder gets its own eval-derived value). Decided (orchestrator,
  2026-12-22): embedder property only — no `EMBEDDING_MIN_SCORE` env override (no
  new env surface; the threshold travels with the provider and is testable).
  Hash and bge score ranges differ; one shared threshold would break the other mode.
- Extend `packages/agents/src/rag.eval.test.ts` with a scored set (relevant vs
  unrelated pairs) run against the docker embedding server (skipped in CI when
  unreachable); pick the bge threshold from the measured separation; record evidence
  + values in DECISIONS.md.
- Optional (worth considering): a CI job that runs the ~110 MB bge container on CPU
  so recall@5 is checked in CI, not only locally.
- Check: eval test passes at the chosen thresholds; CI (no server) still green via
  skip-with-note.

#### 3g. README + docs
- README: "Three ways to run" section (local / docker / cloud), one-command demo
  instructions, model fetch step (automatic via `models-fetch`; the first
  `--profile models up` downloads ~2.6 GB and waits for it, later runs skip it),
  cost semantics
  (0 without cloud), per-embedder thresholds.
- `plans/roadmap.md`: mark Step 4 follow-up done; link this plan.
- Check: README commands verified by running them (live check before merge).

### Branch d — `feat/usage-pricing-marker` (3f, separate small branch)

#### 3f. Usage sink: pricing marker
- `packages/agents/src/llm.ts` / `documents.module.ts`: audit metadata gains
  `pricing: 'none' | 'reported'` (zero-cost local/docker vs provider-reported).
- Check: orchestrator observability test extended; tests green.

## 4. Acceptance criteria

- AC1: `docker compose --profile models up -d && pnpm dev && seed` → ask a question
  → cited answer from the docker chat model, citations only from retrieved chunks,
  embeddings 768-dim from the :8082 server, cost recorded 0. (Runs after branches
  a–c; does not depend on branch d.)
- AC2 (revised per review): without the profile and without provider env, the test
  suite passes unmodified and the abstain behavior of hash mode is verified at 768
  dims (hash vectors change size vs 256, so scores shift slightly; "byte-for-byte
  unchanged" is no longer claimable).
- AC3: recall@5 ≥ 0.8 on the retrieval eval at the per-embedder thresholds (R2).
- AC4: No secrets in compose/images/logs; model IDs, image tags and GGUF checksums
  pinned.
- AC5: ADR 0004 + spec 000 update + DECISIONS.md lines committed in branch a.
- AC6 (branch d): the AC1 run's audit metadata carries `pricing: 'none'`; a
  provider-reported cost carries `pricing: 'reported'`.

## 5. Risks & mitigations

- Model download size/slow cold start → Qwen3-4B-Instruct-2507 Q4 (~2.5 GB) +
  bge-base (~110 MB), bind-mounted `./models`, sha256-verified idempotent fetch
  service (downloads once); predicted cold start < 2 min warm.
- Chat model license → recorded in DECISIONS.md at pin time; not blocking while
  Relay is a personal project (user decision 2026-12-22); revisit before any
  commercial use.
- Cloud key leaking to another host → embedding key falls back to the chat key only
  when both use the same endpoint (3b, tested).
- CPU-only reviewers → profile-gated; default local path always works.
- Dimension mismatch between embedder and schema → one code constant, startup probe
  fails loudly at boot, per-call check as backstop (3b).
- Mixed vector spaces after a mode switch (same 768 size, different models) →
  `chunks.embedding_model` column, retrieval filtered by active embedder, startup
  warning with re-embed count (3c).
- Model server down → API still starts; upload/ask return 503; no hash fallback (3b).
- Threshold regression when switching modes → per-embedder thresholds + eval-gated
  evidence, revert path.
- Orphan documents after migration → documents deleted with chunks (cascade); seed
  re-creates the demo corpus.
- My runtime (user's llama.cpp on 127.0.0.1:5001) → untouched; containers bind
  127.0.0.1:8081/8082; no interruption during implementation.

## 6. Out of scope

- Image/video generation adapters (no spec requires them; the seam is
  provider-agnostic and the ADR notes future generation types plug in the same way).
- GPU passthrough (documented as optional, not required).
- Cloud provider integration tests (spend gate; config-only option).

## 7. Sequencing

```mermaid
graph LR
  A[a: ADR+spec+config+migration] --> B[b: compose services+fetch]
  B --> C[c: eval+thresholds+README]
  A --> D[d: pricing marker]
  C --> E[AC1-AC5 acceptance]
  D --> F[AC6 acceptance]
```
Branches a→b→c are sequential (each builds on the previous); d is independent and
may land any time after a. Each branch is reviewed and merged into `develop` on its
own; AC1–AC5 close after c, AC6 after d.