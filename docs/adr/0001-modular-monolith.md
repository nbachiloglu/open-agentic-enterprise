# ADR 0001 — Start as a modular monolith

- Context: Relay has several parts (API, web, agent runtime, tools, stores).
  The team is one person; the product is not yet split by scale or ownership.
- Decision: one deployable (NestJS app) with modules per container
  (`apps/api` modules map to PLAN.md §3 containers). Split a service out only
  with a concrete reason recorded in a new ADR.
- Alternatives: microservices from day one (rejected: ops cost, no scale need);
  serverless-only (rejected: long agent runs need workers, cold starts hurt).
- Consequences: simpler local dev (Docker Compose), one CI pipeline; module
  boundaries must be enforced by import rules to keep the split option open.
- Check: `packages/*` boundaries + import-linter-style rules in CI (Phase 6).
- Status: accepted (2026-12-21)