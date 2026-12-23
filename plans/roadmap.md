# Relay — Roadmap: Next Steps, Most to Least Recommended

**Goal:** take Relay from "everything working locally" to a portfolio-grade,
demonstrable product: a real dashboard, automated CI, clean repo hygiene, and
(optionally) a real LLM behind the RAG pipeline.

**Out of scope here:** deployment/hosting, multi-user auth beyond the demo
session store, new connectors, rate limiting (deferred by spec 005).

**Current state:** develop @ 63f9211 pushed; API + Swagger UI + seeded DB
running locally; 30 agents tests + 17 api tests pass; typecheck clean.

---

## Step 1 — Dashboard build-out of `apps/web` (most recommended)

**Why first:** it is the visible face of the project. The API has 18 endpoints
but the web app only exercises 3 (login, upload, ask). A dashboard turns the
whole system (RAG, triage, approvals, runs, A2A) into something a reviewer can
click through — highest portfolio value, zero spend, no new dependencies
(keep Next 15 + React 19 as-is).

**Scope** — replace the single-form page with a small multi-view dashboard:

1. **Auth/session shell** — login form (email + password field, drop the
   hardcoded `'dev'`), token kept in `sessionStorage`, logout, redirect to
   login when unauthenticated.
2. **Ask / RAG view** — question box, answer with citation excerpts, abstention
   state; keep the document upload form here.
3. **Inbox view** — `GET /api/inbox`, resolve button → `POST /api/inbox/{id}/resolve`.
4. **Approvals view** — `GET /api/approvals`, approve/reject buttons, propose
   form (`POST /api/approvals`).
5. **Runs view** — start a run (`POST /api/runs`), poll `GET /api/runs/{runId}`,
   show audit trail (`GET /api/runs/{runId}/audit`), dead-letters list.
6. **Agents view** — `GET /api/agents` cards + delegation form
   (`POST /api/delegations`).

**Key tasks (each = one commit, each with a check):**

| # | Step | Files | Check |
|---|------|-------|-------|
| 1a | Typed API client (fetch wrapper, Bearer header, error handling) | `apps/web/src/lib/api.ts` | typecheck passes |
| 1b | Auth shell + session persistence | `apps/web/src/app/page.tsx`, `apps/web/src/lib/session.ts` | login → reload → still signed in (manual/curl-less check in browser) |
| 1c | Ask + upload view (migrate existing forms) | `apps/web/src/app/ask/page.tsx` | ask a seeded question, see citations |
| 1d | Inbox view | `apps/web/src/app/inbox/page.tsx` | triage an item via API, see it in inbox, resolve it |
| 1e | Approvals view | `apps/web/src/app/approvals/page.tsx` | propose → approve → executed state visible |
| 1f | Runs view + audit + dead-letters | `apps/web/src/app/runs/page.tsx` | start a run, see steps + audit events |
| 1g | Agents + delegation view | `apps/web/src/app/agents/page.tsx` | delegate a triage task, see result |
| 1h | Nav shell + README screenshot section | `apps/web/src/app/layout.tsx`, `README.md` | `pnpm --filter @relay/web build` clean |

**Acceptance criteria:**
- Given a logged-in session, when I visit each view, then the corresponding API
  data renders (empty state included) and actions round-trip successfully.
- Given no token, when I open any view, then I am shown the login form.
- `pnpm typecheck` and `pnpm test` remain green; `next build` succeeds.

**Risks / notes:** no new dependencies allowed without the gate (use plain
fetch + React state; no UI kit). Keep inline styles or minimal CSS — matching
the existing style. The hand-written `openapi.json` is the contract reference.

---

## Step 2 — CI: GitHub Actions (second)

**Why second:** cheap, permanent safety net; protects every future commit
(dashboard included). No spend. Do it right after the dashboard so CI guards
the new web code too.

**Scope:** one workflow file, `.github/workflows/ci.yml`:

- Trigger: push to `develop` + pull requests targeting `develop`.
- Job: checkout → `pnpm/action-setup` (pnpm 10.4.1) → `pnpm install --frozen-lockfile`
  → `pnpm typecheck` → `pnpm test` (all 5 packages; no DB needed — tests are
  in-memory/deterministic per PROJECT.md).
- Node 22, `CI=1`.

**Tasks:**

| # | Step | Files | Check |
|---|------|-------|-------|
| 2a | Write workflow | `.github/workflows/ci.yml` | push branch → Actions run green |
| 2b | (optional) branch protection note in git-workflow playbook | `.agents/playbooks/git-workflow.md` | doc only |

**Acceptance criteria:**
- Given a push to any feature branch merged into develop, when the workflow
  runs, then typecheck + all tests pass or the PR is blocked.
- Given a deliberately broken test on a scratch branch, when pushed, then CI
  goes red (proves the check actually fails).

**Risks:** none significant; if `pnpm/action-setup` version drifts, pin exact.

---

## Step 3 — Housekeeping (third, but Step 3a is a 30-second prerequisite)

**Why third:** none of it blocks the dashboard or CI functionally, but 3a
should be done **first** as a one-liner because the remote URL is misspelled
(`open-agenitc-enterprise.git` → `open-agentic-enterprise.git`) and GitHub
prints a move notice on every push.

**Tasks:**

| # | Step | Files | Check |
|---|------|-------|-------|
| 3a | Fix remote URL: `git remote set-url origin git@github.com:nbachiloglu/open-agentic-enterprise.git` | git config | `git ls-remote origin` succeeds, no move notice |
| 3b | Refresh `STATUS.md` (phases done, swagger done, roadmap pointer) | `STATUS.md` | file matches reality, ≤15 lines per template |
| 3c | Refresh `README.md` status section + link to dashboard/CI once they exist | `README.md` | README quickstart still works end-to-end |
| 3d | (optional) pin `runCheck` in `~/.agents/repos.conf` so the pre-push hook runs tests silently | user-level config | needs user approval — skip if not wanted |

**Acceptance criteria:** `git push` clean with no redirect notice; STATUS.md
and README reflect the current state; nothing stale.

**Risks:** 3a touches git config — per the global rules, `git config` changes
need explicit user permission in conversation (3a is exactly that ask).

---

## Step 4 — Real LLM integration (DONE for the self-hosted path; cloud still GATED)

**Status:** the dockerized-models plan ([plans/dockerized-models.md](dockerized-models.md))
landed the provider seam, three-mode config (local/docker/cloud), 768-dim schema,
profile-gated model servers with pinned sha256-verified GGUFs, per-embedder
retrieval thresholds (eval-derived: hash 0.35, bge 0.45, recall@5 = 1.0), and the
README "Three ways to run" section. The remaining gated piece is cloud-provider
integration (spend approval required).

**Why last (cloud part):** it spends money (gate: any spend needs approval), needs
an API key, and the current deterministic hash embedder + lexical answers are a
*deliberate, documented* design (ADR 0003) that keeps tests deterministic and
cost at zero. Do it only when a real model demo is the goal.

**Scope (when un-gated):**

1. **Provider seam** — add an `OpenAiEmbeddingProvider` (or chosen vendor)
   behind the existing `EmbeddingProvider` interface in
   `packages/agents/src/embeddings.ts`; select via env var
   (`EMBEDDING_PROVIDER=hash|openai`). Hash stays the default so tests and
   the free demo keep working.
2. **Model-backed answers** — replace the extractive `answerWithCitations`
   composition with an LLM call that is still citation-bound and abstains when
   retrieval returns nothing (keep the injection-resistance tests green; they
   must run against a fake model, never the real one).
3. **Observability wiring** — feed tokens/cost into the existing audit
   metadata (`ObservabilityMetadata` in the orchestrator already has the fields).
4. **Re-embed** — re-run the seeder so pgvector chunks carry real embeddings;
   keep `minScore` tuning as a follow-up.
5. **Record** — one DECISIONS.md row + supersede ADR 0003's scope note.

**Acceptance criteria:**
- Given `EMBEDDING_PROVIDER=openai` + key, when I ask a seeded question, then
  the answer is model-written but still cites chunks and still abstains on
  irrelevant questions.
- Given no key, when the suite runs, then all tests pass with the hash default
  (determinism preserved).

**Gates:** API key + spend approval before any real call; new dependency
(`openai` SDK) needs a DECISIONS.md line.

**Risks:** cost creep (cap with `maxTokens` + a per-run budget), vendor lock-in
(the provider interface keeps it swappable), test flakiness (never hit the real
API in tests).

---

## Sequencing summary

```mermaid
graph LR
  A[3a fix remote URL] --> B[1 Dashboard build-out]
  B --> C[2 CI workflow]
  C --> D[3b-3d housekeeping refresh]
  D --> E{4 Real LLM - gated on key + spend approval}
```

Recommended execution order: **3a → 1 → 2 → 3b–3d → 4 (only if you provide a
key and approve spend).**