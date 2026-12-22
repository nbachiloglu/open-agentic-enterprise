# Spec 003 — Approval inbox + action agent (capabilities C3, C4)

Status: implemented (Phase 4). Acceptance criteria below are the checks.

## Purpose
Items that need a side effect on an external system (a ticket, a payment,
an access change) go through an approval gate: the agent proposes an action,
a human (approver+ role) approves or rejects it, and only then does the
action agent execute it — through the ToolRegistry, with before/after state
recorded in the audit log. Irreversible actions without approval are never
executed.

## Design rules (PLAN.md §2.1 C3/C4, §3.2 and the llm-agents module)
- Approval is a state machine: `pending → approved | rejected | expired`.
  Only `approved` actions may execute. The gate is code, never a prompt.
- The action agent resolves the tool from the ToolRegistry at execution time
  and refuses tools whose effect is `irreversible` unless the approval row
  explicitly covers that tool name (least privilege).
- Every execution records before/after state in the audit log
  (`action.executed` with `before` and `after` payloads).
- Approvals are append-only records; a decision is written once and is
  immutable. Re-approving an already-decided approval is a no-op error.
- Approval decisions require the approver+ role (enforced by RolesGuard).
- In Phase 4 the action agent is synchronous (approve → execute in the same
  request); queueing through the orchestrator comes with Phase 5.

## Interfaces
- `ApprovalRequest`: { id, itemId, toolName, input, status, createdAt,
  decidedBy?, decidedAt?, executedAt? } — Zod schema in @relay/shared.
- `ApprovalStore` (interface): create/listPending/decide/get; Postgres-backed
  in production (`approvals` table), in-memory for tests.
- `ActionAgent`: `propose(itemId, toolName, input) -> ApprovalRequest`;
  `execute(approvalId) -> { before, after }` (refuses non-approved).
- API: `POST /api/approvals` (propose, admin/member),
  `GET /api/approvals` (list, admin/approver),
  `POST /api/approvals/:id/approve` (approver+),
  `POST /api/approvals/:id/reject` (approver+),
  `POST /api/approvals/:id/execute` (admin, runs the action agent).

## Acceptance criteria (the Phase 4 check)
1. An irreversible/write action proposed without approval is NOT executed:
   executing a pending or rejected approval fails and no tool runs (test).
2. Given an approved action, executing it runs the tool exactly once and
   records `action.executed` with before/after state (test).
3. Approval decisions are immutable: approving an already-decided approval
   returns an error and does not change state (test).
4. `pnpm typecheck` and `pnpm test` pass in all packages.

## Out of scope (later phases)
- Approval queue UI polish (web app, Phase 6).
- Expiry sweeper for stale approvals (Phase 6 hardening).
- Executing approvals through the BullMQ orchestrator (Phase 5 A2A wiring).