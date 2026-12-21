# Playbook: writing tests

## Strength over count
- Each test asserts an observable outcome (return value, state, output, error). A test
  with no assertion, or one that only checks "no exception", doesn't count.
- Prove each new test can fail: break the code under test once (or invert the expected
  value), watch the test fail, then restore.
- Tautological tests prove nothing: an expected value computed the way the code computes
  it (`expect(add(a, b)).toBe(a + b)`) passes by construction. Write the expected value
  out, or take it from an independent source.
- Mock drift: a mock that returns, raises or writes something the real dependency never
  would makes the test pass against behavior that doesn't exist. Base mocks on recorded
  responses or the dependency's documented contract. (Both from Matt Pocock's `tdd`.)
- For core logic, run mutation testing on the changed modules (mutmut or cosmic-ray for
  Python, Stryker for JS/TS/C#, PIT for Java, cargo-mutants for Rust). Surviving mutants
  are missing tests. Coverage is a floor, not the goal.

## What to test
- One behavior per test; name it after the behavior (`rejects_expired_token`), not the
  method.
- Cover boundaries: empty, one, many, maximum, invalid, duplicate, unicode, time zones.
  `qa-worst-case-values.md` has real-world hard values for names, numbers, dates and text.
- For functions with rules that hold for all inputs (round-trips, ordering, idempotence,
  "never negative", "no cross-tenant access"), add property-based tests (Hypothesis,
  fast-check, jqwik, proptest) besides examples.
- For parsers, decoders and anything reading untrusted input (files, requests, CLI
  arguments), add a fuzz target (Atheris, Jazzer, cargo-fuzz, Go's `go test -fuzz`,
  libFuzzer) and run it for a fixed time in CI; keep each crash it finds as a regression
  test.
- Test through public interfaces. Use fakes for things you own; mock only at system
  boundaries (network, clock, randomness, third-party APIs).

## Suite health
- Pyramid: many fast unit tests, fewer integration tests, a few end-to-end tests for
  critical flows.
- Unit tests run in seconds and need no network. Mark slow tests so they can be skipped
  locally and run in CI.
- A flaky test is a bug: fix it or quarantine it with an issue link. Never just rerun
  until green.
- Snapshot tests only for stable output; review every snapshot update as a real change.
