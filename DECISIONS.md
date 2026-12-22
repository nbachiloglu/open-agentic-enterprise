# Decisions
<!-- One line per non-trivial choice, appended at the end. Never edit an old line: a
     reversal is a new line that says "supersedes <id>". Ids are D-YYYYMMDD-<slug>. -->
| ID | Date | Decision | Why | Source |
|----|------|----------|-----|--------|
| D-20261221-product-direction | 2026-12-21 | Build "Relay", an agentic back-office copilot (triage/RAG/actions + approval inbox), as a portfolio-grade market-standard product — not a hackathon entry | User instruction 2026-12-21: market-demand stack, educational + attention-catching; RAG, A2A, MCP, loop engineering, spec-driven development required | User conversation |
| D-20261221-stack | 2026-12-21 | TypeScript end-to-end: NestJS API, Next.js 15/React 19 web, Postgres 16 + pgvector (Drizzle), Redis + BullMQ, Vercel AI SDK + Zod, official MCP SDK, custom A2A layer, Docker Compose | One language, market demand, modular monolith; alternatives rejected in PLAN.md §3.1 | PLAN.md §3.1 |
| D-20261221-git-workflow | 2026-12-21 | Work on `develop` branch (user-created); Conventional Commits; squash merges; PR required (self-review) | User instruction: branch out develop and work from it | User conversation |
| D-20261222-swagger-docs | 2026-12-22 | Serve Swagger UI at /api/docs from a hand-written OpenAPI 3.0 spec (apps/api/src/docs/openapi.json) using swagger-ui-dist@5.18.0, instead of @nestjs/swagger | @nestjs/swagger has no release compatible with NestJS 10 (11.x+ peer-depends on @nestjs/core ^11); user approved docs via the swagger request | npm registry + user conversation |