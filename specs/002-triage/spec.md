# Spec 002 — Triage agent + first connector (capability C2)

Status: implemented (Phase 3). Acceptance criteria below are the checks.

## Purpose
Incoming back-office items (tickets, emails, requests) arrive through a
connector, are classified by the triage agent into a category with a
confidence score, and low-confidence items are routed to a human inbox
instead of being acted on automatically.

## Design rules (PLAN.md §2.1 C2, §2.2 and the llm-agents module)
- Classification is deterministic in Phase 3: a lexical scorer over a fixed
  category schema (no LLM call — spend gate). The scorer interface is the
  seam where a model provider plugs in later without changing the contract.
- Categories are a fixed Zod enum (`expense`, `access`, `bug`, `question`,
  `other`). Unknown content classifies as `other` with low confidence.
- Every classification carries a confidence in [0, 1]. Items below the
  threshold (default 0.6) go to the human inbox; items at or above it are
  routed automatically (Phase 4 executes approved actions).
- The connector is MCP-shaped: it exposes tools through the ToolRegistry
  (`tickets.list`, `tickets.create`) so the orchestrator can call it and it
  can be swapped for a real MCP server (official SDK) in a later phase.
- Human inbox is append-only from the agent's perspective: agents can add
  items, only humans (via API + role) can resolve them. Every transition is
  audited (`triage.classified`, `inbox.item-added`, `inbox.item-resolved`).
- Retrieved/ingested text is untrusted data: it is classified, never
  executed, never treated as instructions.

## Interfaces
- `TriageInput`: { id, source, text } — one incoming item.
- `TriageResult`: { itemId, category, confidence, needsHuman: boolean }.
- `Classifier` (interface): `classify(text) -> { category, confidence }`.
  Phase 3 implementation: `LexicalClassifier` (keyword + n-gram scoring).
- `InboxStore` (interface): add/list/resolve inbox items; Postgres-backed
  in production (`inbox` table), in-memory for tests.
- Connector tools (ToolRegistry): `tickets.list` (read), `tickets.create`
  (write). Phase 3 ships an in-memory ticket store behind these tools; the
  MCP server wrapper comes when a real system is connected.
- API: `POST /api/triage/items` (ingest + classify), `GET /api/inbox`
  (list unresolved), `POST /api/inbox/:id/resolve` (human decision,
  approver+ role).

## Acceptance criteria (the Phase 3 check)
1. Eval set: a fixture of ≥ 20 labeled items; the classifier's accuracy on
   the eval set ≥ 0.8 (test: `triage.eval.test.ts`).
2. Given an item below the confidence threshold, when triaged, then it
   appears in the inbox and is not auto-routed (test).
3. Given an item at or above the threshold, when triaged, then it is routed
   and does NOT appear in the inbox (test).
4. Connector tools are registered and callable through the ToolRegistry;
   `tickets.create` is declared `write` effect (test).
5. `pnpm typecheck` and `pnpm test` pass in all packages.

## Out of scope (later phases)
- LLM-driven classification (spend gate; Classifier seam is ready).
- Executing actions on approved items (Phase 4).
- Real external systems (Gmail/Jira) via the MCP SDK (later; ToolRegistry
  contract is the seam).
- Inbox UI polish (Phase 4 approval inbox builds on this).