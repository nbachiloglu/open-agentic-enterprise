# Playbook: data and platform migration

For schema changes that touch production data, moves to another platform, data format
changes and bulk data operations. Dependency upgrades use `upgrades.md`. Read
`rules/database.md` for the schema rules that apply. (Expand, migrate, contract, as in
the database module and the Google SRE book.)

## 1. Assess

- What changes, how much data, and what breaks if it fails (the blast radius)?
- Can it be rolled back? If not, say so in the plan.

## 2. Plan

- Expand, migrate, contract: add the new shape while the old still works, move the
  data, then remove the old. Never one big change on live data.
- Choose batch size, rate limit and resumability: a killed run continues where it
  stopped; it doesn't restart or corrupt.
- Write down the steps, the expected duration and the rollback for each phase.

## 3. Test on a copy

- Run the whole migration on a production-like copy (anonymized is fine).
- Measure total time, longest lock, slow queries and replication lag.
- Check correctness: row counts, checksums, sample records, and the test suite run
  against the migrated copy.
A migration that has never run on a copy is not ready.

## 4. Execute (gate)

- Running against production data needs the user's go-ahead (global rules §11), with
  the tested plan and the measured duration.
- Use a maintenance window if the plan needs one; otherwise off-peak, with monitoring.
- Run in batches with progress output; watch error rate and latency.
- Keep the rollback ready until step 5 passes.

## 5. Verify

- Row counts and checksums match the plan's expectations.
- Key user flows work on the migrated data, not only the tests.
- Performance is the same or better; investigate any regression before going on.

## 6. Contract (gate)

- Remove the old schema, columns or code paths only after step 5 passed and the user
  agreed: this step is destructive.
- A rollback after contract is a new migration, not a revert.

## 7. Record

- Migration files live in the repo, numbered, never edited after they ran.
- One line in DECISIONS.md: what changed, why, rollback status.
- Update the ER diagram or data-model doc in the same commit.
