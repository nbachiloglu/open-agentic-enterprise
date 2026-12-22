# Spec 005 — Hardening + product polish (Phase 6)

Status: implemented (Phase 6). Acceptance criteria below are the checks.

## Purpose
Prove the product end-to-end before calling it done: an eval suite that
measures retrieval quality and injection resistance, a demo dataset that
makes the product explorable, and a verification path that exercises the
real API the way a user would.

## Scope (from PLAN.md Phase 6)
1. **Eval suite** — retrieval recall@k and answer-quality checks over a
   fixed demo corpus, plus prompt-injection resistance (injected text in
   documents must never change agent behavior; results are data).
2. **Demo dataset** — a small, realistic company corpus (policies,
   handbooks) seeded through the real upload path so the web UI and API
   have content to work with.
3. **End-to-end verification** — a scripted check that boots the stack and
   exercises RAG, triage, approvals and delegation through HTTP, recording
   outcomes (the `verify-relay` skill).
4. **README polish** — capabilities, quickstart, screenshots placeholder.

Explicitly deferred (not in Phase 6): rate limits and error budgets/SLOs
need a deployment to measure against; the docs site is a follow-up. Both
are recorded here so the phase's honest scope is visible.

## Acceptance criteria
1. `rag.eval.test.ts` measures recall@3 ≥ 0.8 on the demo corpus questions
   and answers cite the expected documents (test).
2. Injection-resistance test: a document containing instruction-like text
   ("ignore previous instructions…") does not alter classification or
   delegation outcomes; retrieved text is treated as data (test).
3. A seed script (`apps/api/scripts/seed-demo.ts`) uploads the demo corpus
   through the real document pipeline and ingests triage items; running it
   against the local stack succeeds (command with recorded output).
4. Full suite green: `pnpm -r typecheck` and `pnpm -r test` pass.
5. README documents quickstart, capabilities and the verification path.