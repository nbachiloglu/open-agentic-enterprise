# Spec 001 — Orchestrator + loop engineering

Status: implemented (Phase 2). Acceptance criteria below are the checks.

## Purpose
Run multi-step agent tasks deterministically: control flow lives in
TypeScript, never in the model. The orchestrator executes a plan of typed
steps, enforces budgets, checkpoints progress so a run survives a crash and
resumes, retries only idempotent steps, parks unrecoverable failures in a
dead-letter queue, and writes every meaningful event to an audit log.

## Design rules (from PLAN.md §2.2 and the llm-agents module)
- Control flow in TypeScript: steps are code with Zod-validated inputs and
  outputs. A model (when present) fills slots; it never chooses the next step.
- Every run has a budget: max steps, max wall time, max tokens (counted when
  a model is wired; zero-cost budget enforced now).
- Every completed step is checkpointed with serializable state; a resumed run
  skips completed steps and re-executes at most the in-flight step.
- Retries are allowed only for steps declared `idempotent: true`, with
  exponential backoff and a max-attempts cap.
- A run that exhausts retries is parked in a dead-letter queue with its
  checkpoint state, so an operator can inspect and replay it.
- Every state transition (run started, step started/failed/completed, run
  completed/failed/parked, budget exceeded) is written to an append-only
  audit log with actor, timestamp, and correlation id.
- Irreversible or write-effect tools require human approval (Phase 4 wires
  the approval inbox; the orchestrator already routes by `ToolEffect`).

## Interfaces
- `Orchestrator.run(plan, context) -> RunResult`
  - `RunPlan`: id, name, steps[], budgets.
  - `Step`: id, name, tool (from ToolRegistry) or inline fn, input (Zod),
    idempotent flag, budget contribution.
  - `RunResult`: status (`completed` | `failed` | `parked`), outputs, audit trail.
- `CheckpointStore` (interface): save/load run state — in-memory for tests,
  Postgres (Drizzle) in production.
- `AuditLog` (interface): append events — in-memory for tests, Postgres
  (Drizzle) in production.
- `PgVectorStore implements VectorStore` (ADR 0002): documents/chunks
  persisted in Postgres with pgvector cosine search; replaces
  `InMemoryVectorStore` in the API.
- BullMQ wiring in `apps/api`: runs are enqueued as jobs; job failure after
  max attempts parks the run in the DLQ table.

## Acceptance criteria (the Phase 2 check)
1. Given a run whose second step throws a transient error and the step is
   idempotent, when the run executes, then it retries with backoff and
   completes; the audit log records the retry. (test: `orchestrator.test.ts`)
2. Given a run killed mid-flight, when resumed from its checkpoint, then
   completed steps are not re-executed and the run finishes.
   (test: `orchestrator.test.ts` "resumes from checkpoint")
3. Given a run whose budget (max steps or wall time) is exceeded, when the
   budget trips, then the run stops with status `failed` and reason
   `budget-exceeded`, and the audit log records it. (test)
4. Given a non-idempotent step that fails, when retries exhaust, then the run
   is parked in the DLQ with checkpoint state preserved. (test)
5. Given the API up with Postgres running, when a document is uploaded and a
   question asked, then chunks are stored in Postgres (pgvector) and the
   answer cites them; data survives an API restart. (manual check + test)
6. `pnpm typecheck` and `pnpm test` pass in all packages.

## Out of scope (later phases)
- LLM-driven slot filling (needs provider approval — spend gate).
- Approval inbox UI (Phase 4); the orchestrator exposes the hook.
- A2A delegation between orchestrators (Phase 5).
- OpenTelemetry exporters (Phase 6 hardening; correlation ids exist now).