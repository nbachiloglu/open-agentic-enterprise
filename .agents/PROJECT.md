# Project: Relay — Open Agentic Enterprise

A market-standard, portfolio-grade agentic back-office copilot: specialized agents
(triage, research/RAG, actions) that work company data, delegate over A2A, act through
MCP tools, and route risky actions to a human approval inbox. Built spec-first.
Design detail lives in PLAN.md; this file is the agents' contract.

## Objectives
- Build Relay as a sellable-quality product on the market-demand stack (TypeScript,
  NestJS, Next.js/React, Postgres+pgvector, Redis/BullMQ, MCP, A2A, RAG).
- Demonstrate the four demanded engineering practices: RAG, A2A, MCP, loop engineering,
  plus spec-driven development (specs/ + ADRs as source of truth).
- Ship the MVP vertical slice (Phase 1 in PLAN.md): document in → cited answer out.

## Users
- Portfolio reviewers: employers and clients evaluating the architecture and process.
- (Future product users) operations teams at 50–500-person companies.

## Requirements
- R1: Modular monolith (NestJS API + Next.js web) in a pnpm monorepo; split services
  only with an ADR-backed reason.
- R2: RAG over Postgres 16 + pgvector; answers cite sources; retrieval eval recall@5 ≥ 0.8.
- R3: Agent loops with budgets (steps/tokens/time/cost), checkpoints, fixed retries,
  dead-letter queue; control flow in code, model output validated by Zod.
- R4: MCP tool servers for external systems (official SDK); least-privilege tools;
  read and write tools separate.
  - **Status: deferred** — the ToolRegistry seam is MCP-shaped; the official SDK
    arrives when a real external system is connected (DECISIONS.md
    D-20261223-mcp-sdk-deferred).
- R5: A2A: agent cards + delegation with per-hop budgets; peer results are data, never
  instructions.
- R6: Human approval for irreversible/external/costly actions; append-only audit log;
  OpenTelemetry traces with correlation IDs.
  - **Status: partially deferred** — approval gate and audit log are delivered;
    OpenTelemetry is deferred (runId is the correlation key across audit log,
    checkpoints and DLQ; OTel arrives with a deployed multi-service system —
    DECISIONS.md D-20261223-otel-deferred).
- R7: Spec-driven development: every capability has `specs/<capability>/spec.md` with
  acceptance criteria before implementation; ADRs for hard-to-undo decisions.
- R8: Fixed eval set per agent (typical, edge, adversarial incl. prompt injection) with
  pass threshold, run before/after prompt/model/tool/retrieval changes.
- R9: Strict TypeScript, ESLint + Prettier, Vitest; Docker Compose for local dev.

## Quality priorities
| Rank | Quality | Threshold / scenario |
|------|---------|----------------------|
| 1 | Functional suitability | Each phase's acceptance criteria (PLAN.md §2.1) pass as automated checks |
| 2 | Security | Prompt-injection eval cases pass; no secrets in code/logs; approval gate blocks unapproved irreversible actions (test-proven) |
| 3 | Reliability | Agent run survives a simulated tool failure and resumes from checkpoint; DLQ never silently drops |
| 4 | Maintainability | Specs + ADRs up to date in the same commit as the behavior they describe; strict types, no lint ignores to pass checks |
| 5 | Observability | Every run traceable: prompt version, model, tokens, cost, tool calls |

Cross-cutting concerns: security — see rank 2; privacy — minimum data, personal data to
providers only per approved list; observability — rank 5; cost — free/local models for
evals by default, no spend without asking.

## Constraints
- Portfolio project: no deadline pressure, but each phase must end runnable.
- Local-first: Docker Compose; no cloud spend without explicit approval.
- Node.js ≥ 22, pnpm.

## Stack
- TypeScript strict, Node 22; NestJS (API), Next.js 15 App Router + React 19 (web)
  with inline styles — no Tailwind/shadcn (planned, not implemented).
- PostgreSQL 16 + pgvector (Drizzle ORM) is the only storage — no object storage
  (planned, not implemented); Redis 7 + BullMQ for the run queue.
- Zod + a hand-rolled OpenAI-compatible client in packages/agents/src/llm.ts —
  no Vercel AI SDK; official MCP SDK and OpenTelemetry deferred (planned, not
  implemented; see DECISIONS.md D-20261223-stack-deviations,
  D-20261223-mcp-sdk-deferred, D-20261223-otel-deferred); Vitest; Docker Compose;
  GitHub Actions.

## Commands
| Purpose          | Command |
|------------------|---------|
| Install          | `pnpm install` |
| Run (dev)        | `docker compose up -d && pnpm dev` |
| Test, all        | `pnpm test` |
| Test, one        | `pnpm test <path>` |
| Lint / typecheck | `pnpm lint && pnpm typecheck` |
| Build            | `pnpm build` |

## Patterns
| Task | Example |
|------|---------|
| Capability spec | `specs/` (created in Phase 1) |
| ADR | `docs/adr/` (created in Phase 1) |
| Agent + prompts + evals | `packages/agents/` (created in Phase 1) |

## Preferred tools
- pnpm (workspaces); `rg` for search; Vitest; drizzle-kit for migrations.

## Rigor
`production`

## Relaxed rules
- none

## Active modules
<!-- Confirmed 2026-12-22 by the user ("do housekeeping"). -->
| Module | Why |
|--------|-----|
| architecture | Multi-part system, ADRs and C4 diagrams required (PLAN.md §3) |
| backend-api | NestJS REST + WebSocket API, MCP servers |
| frontend-web | Next.js/React dashboard + approval inbox |
| database | Postgres + pgvector schema and migrations |
| llm-agents | Agents, RAG, MCP tools, A2A, prompts, evals |
| security-sensitive | Auth, RBAC, approval gates, audit log, untrusted model/tool input |
| containers-docker | Docker Compose local environment |

## Gates (ask before)
- Any spend (LLM API credits, cloud hosting).
- Merging into `main` or any release/tag (ask once the first version is
  ready; user granted 2026-12-22: full autonomy for develop-branch work).
- Deploy to a public environment.
- Destructive migrations; new dependencies beyond PLAN.md §3.1.
- Changing an accepted ADR (superseding ADR required).

## Do not read / do not edit
- `node_modules/`, `.next/`, `dist/` — generated, never read.
- `vendor/` if added later — reference-only clones, never edit.

## Git workflow
- Kit copies in .agents/ (rules, playbooks): committed
- Kit hooks: on — a pre-commit hook runs on every commit (warns on new docs
  outside docs/ and scans staged content for secret-shaped strings)
- STATUS.md: local (in .git/info/exclude)
- Workflow: develop-branch (integration branch `develop`; `main` gets finished versions)
- Default branch: main
- Branch names: `<type>/<short-description>`
- Commit format: Conventional Commits
- Merge strategy: squash
- Pull request required to merge: yes (solo project: self-review only)
- Live check before merge: `pnpm lint && pnpm typecheck && pnpm test` (once Phase 1 lands)
- Agent pushes the integration branch in autonomous runs (`kit-step push`): yes
  (user granted 2026-12-22: full autonomy on develop until the first version is
  done; merges into `main` still require asking)
- AI attribution trailer on commits: none

## Project hard rules
- No capability implemented without its spec in `specs/` — enforced by review.
- No secrets in code, logs or commits — enforced by `.gitignore` + review + kit hooks once configured.
- Model/tool output never reaches SQL, shell, HTML or paths unvalidated — enforced by review + evals.
- Irreversible actions require approval — enforced by tests (Phase 4 check).