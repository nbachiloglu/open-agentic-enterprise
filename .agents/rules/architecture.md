# Module: architecture and design
Practices: ADRs (Nygard), C4 model, Google SRE (SLOs).

- Record significant decisions as ADRs in `docs/adr/NNNN-title.md`: Context, Decision,
  Alternatives, Consequences (with the design review's predicted numbers), Check (what
  enforces it, or `none: <why>`), Status (proposed, accepted, superseded by NNNN).
  DECISIONS.md lines link to the ADR when one exists.
- Before changing structure, read the ADRs for that area. A change that conflicts with an
  accepted ADR needs a new, superseding ADR and is a gate.
- Keep C4 context and container diagrams (Mermaid or Structurizr) in `docs/architecture/`,
  updated in the same commit as the change.
- Non-functional requirements carry numbers in PROJECT.md (latency, throughput,
  availability, cost). Production services define SLOs from them; designs and ADRs say
  how they meet them. Track an error budget per SLO; when it runs out, reliability work
  comes before features.
- Observability: structured logs with correlation IDs; metrics for the four golden
  signals (latency, traffic, errors, saturation); traces across the full request path
  (keep all error traces, sample the rest).
- Alerts fire on SLO violations or error-budget burn, not raw thresholds. Every alert
  links to a runbook: what it means, what to check, what to do.
- Start as a modular monolith. Split a service out only for a concrete reason (scale,
  team ownership, release cadence, isolation), recorded in an ADR.
- One responsibility per module. Dependencies point inward: domain code doesn't import
  frameworks, I/O or UI. No cyclic dependencies.
- Turn architecture rules into automated checks (import-linter, dependency-cruiser,
  ArchUnit) and run them in CI.
- Contracts between parts are explicit and versioned (OpenAPI, JSON Schema, protobuf,
  event schemas). Change the contract first, then both sides.
- Each data store has one owning component; others use its API or events.
- Async messaging: idempotent consumers, messages with an ID and schema version, a
  monitored dead-letter queue.
