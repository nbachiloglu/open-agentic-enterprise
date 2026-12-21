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
- **Frontend:** Next.js 15 (App Router, React 19), Tailwind CSS, shadcn/ui
- **Agents:** custom orchestrator (no framework lock-in) with A2A agent cards, MCP tools, structured outputs validated with Zod
- **RAG:** PostgreSQL 16 + pgvector; ingestion pipeline with chunking + embeddings
- **Queue:** Redis + BullMQ for agent jobs, retries, dead-letter queue
- **Observability:** OpenTelemetry traces, structured logs with correlation IDs
- **Dev:** Docker Compose (postgres, redis, app), pnpm workspaces, Vitest, ESLint + Prettier
- **Process:** spec-driven development — `specs/` (capability specs with acceptance criteria) + `docs/adr/` (architecture decision records)

## Repository layout (planned)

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

## Status

Planning phase. See [PLAN.md](PLAN.md) for the phased roadmap and
[DECISIONS.md](DECISIONS.md) for the decision log. Work happens on the `develop` branch.

## License

MIT (planned — see DECISIONS.md).