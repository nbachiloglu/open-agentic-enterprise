# Module: databases and schemas

- Change the schema only through migration files in the repo. Never edit an applied
  migration; never change a shared database by hand.
- Renames and drops use expand, migrate data, contract, so old and new code both work
  during a deploy. Destructive migrations (drop, truncate, bulk delete) are a gate.
  A migration that moves production data follows `.agents/playbooks/data-migration.md`.
- Every query is parameterized.
- Integrity lives in the database: NOT NULL, foreign keys, UNIQUE and CHECK constraints.
- Index foreign keys and frequent filter or sort columns. Run EXPLAIN on new heavy queries;
  put the plan in the PR description or commit message.
- Use a transaction for multi-row writes that must succeed or fail together.
- Money as integer minor units or DECIMAL, never float. Timestamps in UTC with a time
  zone type.
- The app connects with a least-privilege role (not owner or superuser); migrations run
  with a separate role. Set statement timeouts and connection-pool limits.
- Backups are automated and a restore has been tested; record the last test date.
- Never query production data without a gate. Development uses seeds or fixtures.
- Large backfills run in batches, are resumable and are tested on a copy first.
- List personal-data columns in the docs; encrypt at rest where required.
- Keep a Mermaid `erDiagram` in the docs, updated with each migration.
