# Relay — the spec-driven agentic back-office copilot

Relay is a production-grade platform that gives a company a network of specialized AI
agents working on its back office: they triage incoming requests, research company
knowledge, prepare actions, and ask a human to approve anything that matters. Every
agent action is recorded, every retrieval cites its source, and every capability is
described by a spec before it is built.

It is built as a **portfolio product**: real market-demand stack, real architecture
patterns (RAG, A2A, MCP, loop engineering, spec-driven development), built the way a
product team would build it.

## What it does

| Capability | How |
|------------|-----|
| **Triage** incoming emails, tickets and requests | Triage agent classifies, extracts, routes |
| **Research** answers from company knowledge | RAG over indexed documents (Postgres + pgvector), answers cite sources |
| **Act** on external systems | MCP tool servers (Gmail, Jira, Slack, …) with least-privilege tools |
| **Collaborate** across agents | A2A protocol: agent cards, task delegation, capability discovery |
| **Stay accountable** | Human approval inbox for irreversible actions; append-only audit log |
| **Stay trustworthy** | Spec-driven development: `specs/` are the source of truth; ADRs record every hard-to-undo decision |

## Architecture (C4 container view)

```mermaid
flowchart TB
    subgraph clients [Clients]
        UI[Next.js dashboard + approval inbox]
    end
    subgraph api [API layer]
        API[NestJS API - REST + WebSocket]
        MCP[MCP tool servers - Gmail, Jira, Slack]
    end
    subgraph agents [Agent runtime]
        ORCH[Orchestrator - loop engineering, budgets, checkpoints]
        TRIAGE[Triage agent]
        RESEARCH[Research agent - RAG]
        ACTIONS[Action agents - approval-gated]
    end
    subgraph data [Data layer]
        PG[(PostgreSQL 16 + pgvector)]
        REDIS[(Redis + BullMQ queues)]
        S3[(Object storage - documents)]
    end
    UI --> API
    API --> ORCH
    ORCH --> TRIAGE
    ORCH --> RESEARCH
    ORCH --> ACTIONS
    TRIAGE <--> |A2A delegation| RESEARCH
    RESEARCH --> PG
    ACTIONS --> MCP
    ORCH --> REDIS
    API --> PG
```

## Technology

- **Language:** TypeScript end-to-end (strict mode)
- **API:** NestJS (REST + WebSocket), OpenAPI contract
- **Frontend:** Next.js 15 (App Router, React 19) with inline styles from a hand-rolled design token module (`apps/web/src/lib/theme.ts`) — Tailwind/shadcn planned, not implemented
- **Agents:** custom orchestrator (no framework lock-in) with A2A agent cards, MCP-shaped tool registry (official MCP SDK deferred), structured outputs validated with Zod
- **RAG:** PostgreSQL 16 + pgvector; ingestion pipeline with chunking + embeddings
- **Queue:** Redis + BullMQ for agent jobs, retries, dead-letter queue
- **CI:** GitHub Actions workflow (`.github/workflows/ci.yml`) runs typecheck + tests on push to `develop` and PRs targeting `develop`
- **Observability:** runId correlation across audit log, checkpoints and DLQ — OpenTelemetry planned, not implemented
- **Dev:** Docker Compose (postgres, redis, app), pnpm workspaces, Vitest
- **Process:** spec-driven development — `specs/` (capability specs with acceptance criteria) + `docs/adr/` (architecture decision records)

## Quickstart

```bash
# 1. Start the data layer (Postgres 16 + pgvector, Redis 7)
docker compose up -d

# 2. Install dependencies and configure the environment
pnpm install
cp .env.example .env   # defaults match docker-compose.yml

# 3. Apply the database schema
pnpm --filter @relay/api db:push

# 4. Run the API and the dashboard
pnpm --filter @relay/api dev      # http://localhost:3000/api/health (Swagger UI: /api/docs)
pnpm --filter @relay/web dev      # http://localhost:3001

# 5. Seed the demo dataset (optional)
npx tsx apps/api/scripts/seed-demo.ts
```

## Verify it end-to-end

The scripted checks live in the test suite and the seed script:

```bash
pnpm -r typecheck   # strict TypeScript across all packages
pnpm -r test        # unit + eval tests (RAG recall, triage accuracy,
                    # approval gate, A2A delegation, orchestrator loops)
npx tsx apps/api/scripts/seed-demo.ts   # seeds documents + triage items
```

A manual end-to-end pass (with the stack running):

```bash
# Log in and ask a question over the seeded corpus
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@relay.dev","password":"demo"}' | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')
curl -s -X POST localhost:3000/api/ask -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"question":"what is the refund policy"}'

# Delegate work between agents (A2A)
curl -s -X POST localhost:3000/api/delegations -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"fromAgentId":"22222222-2222-4222-8222-222222222222","toAgentId":"33333333-3333-4333-8333-333333333333","capability":"classify","input":{"text":"expense refund"},"budget":{"maxSteps":2,"maxWallTimeMs":1000}}'
```

## Repository layout

```
apps/
  api/          # NestJS backend
  web/          # Next.js dashboard
packages/
  agents/       # agent runtime, orchestrator, agent cards
  tools/        # MCP tool servers and adapters
  shared/       # shared types, zod schemas, event contracts
specs/          # capability specs (source of truth)
docs/
  adr/          # architecture decision records
  architecture/ # C4 diagrams
.agents/        # agent rules kit (PROJECT.md, rules, playbooks)
```

## Dashboard

The web app (`apps/web`) is a multi-view dashboard built with Next.js 15 App Router + React 19.
It exercises every API endpoint through a typed client:

| View | Route | What it does |
|------|-------|-------------|
| Login | `/` | Sign in with email + password; token stored in sessionStorage |
| Ask / RAG | `/ask` | Upload documents, ask questions, see cited answers or abstention |
| Inbox | `/inbox` | Review triage items awaiting human action, resolve them; send items to triage |
| Approvals | `/approvals` | Propose side-effecting actions, approve or reject pending ones |
| Runs | `/runs` | Start orchestrator runs, poll status, view audit trail, inspect dead letters |
| Agents | `/agents` | Browse agent cards, delegate work via A2A ("Use this card" fills the form) |

All views require authentication (Bearer token from login). The nav shell links every view,
highlights the active one, and shows the signed-in role with a Log out action.

### Design system

The dashboard uses a zero-dependency, three-tier semantic token system: raw palette
(hex) → semantic tokens (surface/text/border/accent/status/spacing/font/radius/shadow) →
component styles (card/button/input/badge as `React.CSSProperties`). Status badges share
one semantic map (`tokens.status`) across every view; pseudo-class states (:hover/:focus)
live in `apps/web/src/app/globals.css`, which mirrors the token values. No new
dependencies were added. Full rationale, palette and per-screen specs:
[docs/design/PROPOSAL.md](docs/design/PROPOSAL.md).

### Screenshots

<!-- Screenshot placeholders — capture with the stack running (Quickstart above).
     Replace each comment with: ![View](docs/screenshots/<file>.png) -->

- **Login** (`/`): email + password form; signed-in state shows identity, quick links and Log out.
- **Ask / RAG** (`/ask`): document upload card + question card with cited answers (blockquote excerpts) or the abstention line.
- **Inbox** (`/inbox`): "Send to triage" form + open items with category badge, confidence and Resolve.
- **Approvals** (`/approvals`): propose form + pending approvals with status badge and Approve/Reject.
- **Runs** (`/runs`): start-a-run form, live status badge, audit trail, dead-letters list.
- **Agents** (`/agents`): agent cards with capabilities and budget + delegation form with result.

## Three ways to run (AI provider layer, ADR 0004)

The RAG pipeline runs in one of three modes, selected entirely by env (see
[.env.example](.env.example)). Cost is 0 unless a cloud provider is selected.

| Mode | Trigger | Models | Cost |
|------|---------|--------|------|
| **local** (default) | no provider env | deterministic hash embedder (768-dim), no network | 0 |
| **docker** | `LLM_PROVIDER=openai` + 127.0.0.1 URLs | Qwen3-4B-Instruct-2507 (chat) + bge-base-en-v1.5 (embeddings) | 0 |
| **cloud** | `LLM_PROVIDER=openai` + real base URL + key | any OpenAI-compatible endpoint | spend (gated) |

### Local (default)

The Quickstart above is the local mode: no provider env is needed, the hash
embedder is deterministic, tests and the suite run offline, cost is 0.

### Docker (one-command demo, cost 0)

```bash
# 1. Start Postgres + Redis + the model servers (chat :8081, embeddings :8082)
docker compose --profile models up -d

# 2. Point the app at the local model servers
cp .env.example .env   # uncomment the docker-mode block (127.0.0.1 URLs)

# 3. Run the API as usual
pnpm dev
```

The first `--profile models up -d` downloads ~2.6 GB of pinned model files
(Qwen3-4B-Instruct-2507 Q4_K_M for chat, bge-base-en-v1.5 f16 for embeddings,
sha256-verified by the `models-fetch` service) into the git-ignored `./models`
folder and waits for it; later runs skip the download. The model servers run
on loopback ports only (127.0.0.1:8081/8082) and cost nothing — no cloud
provider is involved. `UID`/`GID` in `.env` control who owns the downloaded
files (defaults to 1000:1000).

Chat and embeddings are independent endpoints: `EMBEDDING_BASE_URL` falls back
to `OPENAI_BASE_URL`, and `EMBEDDING_API_KEY` falls back to `OPENAI_API_KEY`
only when the endpoint is the same — a cloud key never reaches another host.
Every mode uses the same 768-dimension embedding space (`EMBEDDING_DIMENSIONS`
in code, not env), so switching modes needs no schema change. Retrieval
thresholds are per-embedder properties (hash 0.35, bge 0.45 — eval-derived,
see DECISIONS.md `D-20261223-embedder-thresholds`), so switching modes never
breaks the abstain/recall balance.

### Cloud (spend-gated)

Set `LLM_PROVIDER=openai` with a real base URL and key (plus `EMBEDDING_MODEL`
returning 768-dim vectors, or `dimensions: 768` in the request). Any spend
requires approval first (PROJECT.md gate).

> **Note — dev data policy (migration 0004):** the `vector(256) → vector(768)`
> migration is destructive: it drops existing chunks and documents (the seed
> script re-creates the demo dataset). This was approved for development data
> only (2026-12-22). Never run it against data you care about.

## Status

Phases 0–6 implemented on `develop`: RAG pipeline with citations and abstention,
orchestrator with loop engineering (retries, checkpoints, budgets, dead-letter queue),
triage agent with a human inbox, approval-gated actions with before/after audit, and
A2A delegation with capability and budget checks. The multi-view dashboard is fully
built out (login/home, ask/RAG, inbox, approvals, runs, agents — per
[plans/dashboard-design.md](plans/dashboard-design.md)), the API is documented with
Swagger UI at `http://localhost:3000/api/docs`, and GitHub Actions CI
(`.github/workflows/ci.yml`, typecheck + tests) guards every push to `develop` and
every PR. The orchestrator's usage/budget enforcement (maxSteps, maxWallTimeMs,
maxTokens) is live (Phase 1). See [plans/roadmap.md](plans/roadmap.md) for next steps,
[PLAN.md](PLAN.md) for the phased roadmap, [DECISIONS.md](DECISIONS.md) for the
decision log and `specs/` for the acceptance criteria behind each capability.

## License

MIT (planned — see DECISIONS.md).