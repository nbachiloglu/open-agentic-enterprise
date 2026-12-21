# Module: data engineering and pipelines

- Jobs are idempotent: rerunning a partition gives the same result (overwrite the
  partition or upsert on a key; never a blind append). Deduplicate on a business key and
  handle late-arriving data explicitly.
- Validate schema and quality at ingestion: types, nulls, ranges, uniqueness, row counts
  against the previous run. Fail on violations and quarantine bad rows.
- Schema changes to shared outputs are backward compatible or versioned (data contracts);
  consumers are told before a breaking change.
- Raw data is immutable. Transformations write new layers (raw, clean, marts).
- Process incrementally by partition (usually date). Backfills are parameterized by range
  and batched. Queries prune partitions instead of scanning whole tables (cost).
- All timestamps in UTC; convert only for display.
- Transformations are pure functions tested on small fixtures; tests never read
  production data.
- Each output records its sources and the job version that produced it (lineage).
- No data in git: object storage or DVC. Fixtures are small and synthetic or anonymized;
  personal data is masked outside production.
- The orchestrator retries only idempotent tasks, alerts on failure and has an SLA per
  pipeline.
- Credentials come from a secret store; service accounts have least privilege; scraping
  respects robots.txt, terms of use and rate limits.
