# Relay — Development Plan

Status: v1 (2026-12-21). Product direction confirmed by the user on 2026-12-21
(see DECISIONS.md). This plan replaces any hackathon-scoped plan: Relay is built as a
market-standard, portfolio-grade product, not for the Devpost challenge.

---

## 1. Problem and goal

**Goal (one sentence):** build Relay, an agentic back-office copilot for mid-size
companies — specialized agents (triage, research/RAG, actions) that work company data,
delegate to each other over A2A, act through MCP tools, and route anything risky to a
human approval inbox — developed spec-first, on a stack companies actually demand.

**Who needs it:** operations teams at 50–500-person companies drowning in email,
tickets and internal requests. Today they do this with manual triage, scattered docs
and copy-paste; the cost is hours per day per person and slow response times.

**Evidence of demand (what buyers already do):** companies pay for helpdesk triage
(Zendesk AI), RAG platforms (Glean, Dust), and agent frameworks (LangGraph, CrewAI);
the 2025–2026 enterprise AI spend concentrates on exactly these capabilities.

**Smallest version that is useful alone (MVP):** one connector (email or a ticket
source), one RAG corpus, one approval inbox, one audited action. Everything else is
later.

**Explicitly out of scope:** multi-tenant SaaS billing, SOC 2 compliance work,
mobile apps, on-prem installers, training/fine-tuning models, real payment data.

## 2. Product definition

### 2.1 Capabilities (each becomes a spec in `specs/`)

| # | Capability | Agents/tech | Acceptance (Given/When/Then) |
|---|-----------|-------------|------------------------------|
| C1 | Ingestion & RAG | Research agent, pgvector | Given a document uploaded, when a question matching it is asked, then the answer cites the source chunk and recall@5 ≥ 0.8 on the eval set |
| C2 | Triage & routing | Triage agent, BullMQ | Given a new incoming item, when it is processed, then it is classified into a category with confidence; low confidence goes to the human inbox |
| C3 | Action execution | Action agents, MCP tools | Given an approved action, when executed, then the external system change is recorded in the audit log with before/after state |
| C4 | Human approval | Approval inbox UI | Given an irreversible action proposed, when not approved within policy, then it is never executed and the proposer is notified |
| C5 | A2A delegation | Agent cards, task delegation | Given agent A needs agent B's capability, when it delegates, then B's agent card is consulted, the task runs with budgets, and the result returns as data, never as instructions |
| C6 | Observability & audit | OpenTelemetry, audit log | Given any agent run, then a trace exists with prompt version, model, tokens, cost, tool calls; every state change is in the append-only audit log |

### 2.2 Loop engineering (the orchestrator)

- Every agent run is a loop with: **budgets** (max steps, tokens, wall time, cost),
  **checkpoints** (serializable state after each step, resumable), **retries** (fixed
  small count, only idempotent steps), **dead-letter** (failed runs parked, never
  silently dropped), **circuit breakers** (per tool and per provider).
- Control flow lives in TypeScript code, never in the model. The model only fills
  structured slots validated by Zod schemas.

### 2.3 Spec-driven development (the process)

- `specs/<capability>/spec.md` — purpose, interfaces, acceptance criteria, eval set.
  A capability is not "done" until its spec's checks pass.
- `docs/adr/NNNN-*.md` — every hard-to-undo decision (Nygard format).
- `DECISIONS.md` — one-line decision log linking to ADRs.
- Prompts are versioned files under `packages/agents/prompts/`, never inline strings.
- Fixed eval set per agent (typical, edge, adversarial incl. prompt injection) with a
  pass threshold, run before and after any prompt/model/tool/retrieval change.

## 3. Architecture

```mermaid
flowchart TB
    subgraph clients [Clients]
        UI[Next.js 15 dashboard - React 19, Tailwind, shadcn/ui]
    end
    subgraph api [API - NestJS]
        REST[REST + OpenAPI]
        WS[WebSocket - live agent runs]
        AUTH[Auth + RBAC - session/JWT]
    end
    subgraph runtime [Agent runtime - packages/agents]
        ORCH[Orchestrator - budgets, checkpoints, retries]
        A1[Triage agent]
        A2[Research agent - RAG]
        A3[Action agent - approval-gated]
        CARDS[A2A agent cards + registry]
    end
    subgraph tools [MCP tool servers - packages/tools]
        M1[Gmail connector]
        M2[Ticket connector]
        M3[Calendar and docs connectors]
    end
    subgraph data [Data layer]
        PG[(Postgres 16 + pgvector - relational + vectors + audit)]
        RD[(Redis + BullMQ - jobs, retries, DLQ)]
        OBJ[(Object storage - uploaded documents)]
    end
    UI --> REST
    UI --> WS
    REST --> AUTH
    REST --> ORCH
    ORCH --> A1
    ORCH --> A2
    ORCH --> A3
    A1 <--> |A2A| A2
    A2 <--> |A2A| A3
    A3 --> M1
    A3 --> M2
    A3 --> M3
    A2 --> PG
    ORCH --> RD
    A2 --> OBJ
```

**Style:** modular monolith first (NestJS modules = the containers above), split into
services only with an ADR-backed reason. One owning component per store: Postgres owns
all relational + vector data; Redis owns job state only.

### 3.1 Stack decisions (full ADRs in `docs/adr/`)

| Area | Choice | Why (alternatives rejected) |
|------|--------|------------------------------|
| Language | TypeScript strict, Node 22 | One language end-to-end; team-market demand. (Python rejected for the API: two languages doubles the contract surface; Python kept only for eval scripts if needed) |
| API | NestJS 10 + Fastify | DI, modules, guards — maps cleanly to the modular monolith; enterprise-standard. (Express rejected: no structure; Fastify directly rejected: Nest gives more for this shape) |
| Frontend | Next.js 15 App Router, React 19, Tailwind, shadcn/ui | Market standard, SSR for the marketing shell, RSC for dashboards. (Vite+React rejected: no server layer needed yet; Angular/Vue rejected: smaller hiring/demand pool for this product) |
| ORM | Drizzle ORM + drizzle-kit migrations | Type-safe SQL, light, fast migrations. (Prisma rejected: heavier runtime, codegen step; TypeORM rejected: legacy patterns) |
| Database | PostgreSQL 16 + pgvector | One store for relational + vectors + full-text + audit; avoids a second vector DB. (Pinecone/Weaviate rejected for MVP: extra service, extra cost; revisit at scale with an ADR) |
| Queue | Redis 7 + BullMQ | Battle-tested jobs, retries, DLQ, rate limits. (RabbitMQ rejected: heavier ops; SQS rejected: cloud lock-in) |
| LLM access | Vercel AI SDK (provider-agnostic) + Zod structured outputs | Swap models without rewrites; pin exact model IDs. (LangChain rejected: framework lock-in, the orchestrator is ours; raw SDK per provider rejected: duplicated plumbing) |
| A2A | Custom agent cards + delegation over HTTP, modeled on the A2A protocol (agent card JSON, task lifecycle) | Educational + standards-aligned; no mature stable library to depend on yet. Revisit when a stable SDK exists (ADR trigger) |
| MCP | Official `@modelcontextprotocol/sdk` for tool servers | The market standard for tool access; connectors become reusable servers |
| Auth | Lucia-style session auth or Auth.js + RBAC roles (admin, approver, member) | Least privilege in code, never in prompts |
| Observability | OpenTelemetry + pino structured logs; Grafana/Prometheus in compose | Correlation IDs across API → orchestrator → tools |
| Testing | Vitest + supertest; eval harness in `packages/agents/evals/` | Deterministic, fast; evals are first-class checks |
| Packaging | pnpm workspaces, Docker Compose for local; CI via GitHub Actions | Monorepo shares types/schemas |

### 3.2 Security posture (cross-cutting)

- All external input untrusted: validate at boundaries (Zod), parameterized SQL only.
- Retrieved documents and tool results are data, never instructions (prompt-injection
  defense is a design requirement; eval set includes injection cases).
- Secrets in env/secret store only; `.env` gitignored, `.env.example` committed.
- Irreversible/external/costly actions require human approval; access control in code.
- Model output never reaches SQL/shell/HTML unvalidated or unencoded.
- Personal data sent to a provider only with an approved provider list (PROJECT.md).

## 4. Phased roadmap (each phase ends in a runnable check)

### Phase 0 — Foundations (this plan's commit)
- Agent rules kit (`.agents/`), PROJECT.md, README, PLAN, DECISIONS, STATUS.
- Check: files committed on `develop`.

### Phase 1 — Skeleton + vertical slice
- pnpm monorepo scaffold; NestJS API + Next.js web; Docker Compose (postgres+pgvector, redis);
  Drizzle migrations; auth + RBAC; health endpoint.
- **Vertical slice:** upload a document → it is chunked + embedded → a question about it
  returns a cited answer (C1 minimal).
- Check: `docker compose up`, `pnpm test`, one end-to-end test through the slice.

### Phase 2 — Orchestrator + loop engineering
- Orchestrator with budgets, checkpoints, retries, DLQ; BullMQ wiring; OpenTelemetry;
  audit log table + writer.
- Check: a scripted run survives a simulated tool failure and resumes from checkpoint.

### Phase 3 — Triage agent + first connector (C2)
- Email or ticket connector as an MCP server; triage agent with classification schema;
  confidence threshold → human inbox.
- Check: eval set for triage passes threshold; inbox shows low-confidence items.

### Phase 4 — Approval inbox + action agent (C3, C4)
- Approval queue UI; approve/reject with audit; action agent executes approved actions
  through MCP tools with before/after recording.
- Check: irreversible action without approval is never executed (test proves it).

### Phase 5 — A2A delegation (C5)
- Agent cards registry; research agent delegates to triage/action agents; budgets and
  data-only results enforced per hop.
- Check: delegation test incl. denied-capability and over-budget cases.

### Phase 6 — Hardening + product polish
- Full eval suite (retrieval recall + answer quality + injection); rate limits; error
  budgets/SLOs; docs site; demo dataset; README screenshots.
- Check: full suite green; `verify-relay` skill demonstrates the product end-to-end.

**Riskiest assumption:** that a custom A2A layer (vs. waiting for a stable SDK) is worth
building now. Mitigation: Phase 5 is last before hardening; the agent-card format is
kept protocol-shaped so a swap is cheap. If wrong, the ADR supersedes it.

## 5. Working agreement

- Branch: `develop` (integration). Feature branches `<type>/<short-description>`.
- Every phase: spec first (`specs/`), then code, then checks. No spec, no build.
- Commits: Conventional Commits; small, one logical change each.
- Gates (ask the user before): any spend (LLM API, cloud), any push/deploy to a public
  environment, any destructive migration, any new dependency beyond the table above.