# Spec 004 — A2A delegation (capability C5)

Status: implemented (Phase 5). Acceptance criteria below are the checks.

## Purpose
Agents delegate work to each other through a protocol-shaped agent-card
registry: a research agent can delegate classification to the triage agent
or execution to the action agent. Every delegation is checked against the
delegate's declared capabilities and budgets before any work happens;
results cross the hop as data only, never as instructions.

## Design rules (PLAN.md §2.1 C5, §3.2 and the llm-agents module)
- An AgentCard is protocol-shaped (JSON, versioned): { id, name, version,
  capabilities: string[], maxBudget: { maxSteps, maxWallTimeMs } }. The
  format is kept close to the A2A agent card shape so a swap to the official
  SDK is cheap (PLAN.md risk note).
- The registry is code: `register(card)`, `get(id)`. Duplicate ids are
  rejected. Cards are data; registering a card never executes anything.
- Delegation checks, in order, all enforced in code:
  1. The delegate card exists (unknown agent → denied).
  2. The delegate declares the requested capability (denied-capability case).
  3. The requested budget fits the delegate's maxBudget (over-budget case).
- A delegation carries a budget (steps + wall time) and returns a
  data-only result: { ok, data?, reason? }. Results are never executed as
  instructions by the delegating agent (untrusted-data rule).
- Delegation depth is bounded: a delegated task may not delegate again in
  Phase 5 (maxDepth 1); deeper chains come with the orchestrator wiring.
- The custom layer is deliberate (PLAN.md risk note): if the A2A SDK
  stabilizes, the card format and checks map onto it directly.

## Interfaces
- `AgentCardSchema`: { id uuid, name, version, capabilities: string[],
  maxBudget: { maxSteps, maxWallTimeMs } } — Zod in @relay/shared.
- `DelegationRequestSchema`: { fromAgentId, toAgentId, capability, input,
  budget: { maxSteps, maxWallTimeMs } }.
- `DelegationResultSchema`: { ok: boolean, data?: unknown, reason?: string }.
- `AgentRegistry`: register/get/list; rejects duplicates.
- `Delegator`: `delegate(request) -> DelegationResult`; performs the three
  checks and invokes the delegate's handler (a function registered with the
  card id). Handlers receive data and return data.
- API: `GET /api/agents` (list cards), `POST /api/delegations` (delegate).

## Acceptance criteria (the Phase 5 check)
1. A delegation to a registered agent with the capability and a fitting
   budget executes and returns data (test).
2. Delegation for a capability the delegate does not declare is denied
   before any work runs (test).
3. Delegation with a budget exceeding the delegate's maxBudget is denied
   (test).
4. Delegation to an unknown agent is denied (test).
5. `pnpm typecheck` and `pnpm test` pass in all packages.

## Out of scope (later phases)
- Network transport (HTTP/A2A SDK); Phase 5 is in-process with the
  protocol-shaped contract as the seam.
- Multi-hop delegation chains (depth > 1).
- Delegated runs through the BullMQ orchestrator queue.