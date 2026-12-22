# ADR 0002 — PostgreSQL 16 + pgvector as the single store

- Context: Relay needs relational data, vector search for RAG, full-text
  search, and an audit log. A dedicated vector DB (Pinecone, Weaviate) adds a
  service and cost.
- Decision: PostgreSQL 16 with the pgvector extension owns all persistent
  data; Redis owns job/queue state only. One owning component per store.
- Alternatives: Postgres + Pinecone (rejected for MVP: extra service, extra
  cost, no scale evidence yet); single NoSQL store (rejected: relational
  integrity + audit needs).
- Consequences: one migration path (Drizzle), simpler backups; vector search
  at pgvector performance is enough until ~millions of chunks — revisit with
  a superseding ADR when evals show a need.
- Check: migrations in `apps/api` (Phase 1); compose service
  `pgvector/pgvector:pg16` in `docker-compose.yml`.
- Status: accepted (2026-12-21)