# Playbook: performance

Treat every optimization as a hypothesis to measure.

1. Name the workload (real input sizes, real request mix) and the goal as a number
   (p95 latency, throughput, memory, bundle size, cost per request).
2. Measure the baseline before changing anything. Repeat runs, warm up, and report the
   median and p95, not one run. Note the machine and versions.
3. Profile to find the hot path (py-spy, cProfile, `perf`, Chrome DevTools, `EXPLAIN`,
   flame graphs, tracing spans). Don't optimize code the profile doesn't point at.
4. Change one thing, rerun the same workload, compare. Keep the change only if the gain is
   larger than run-to-run noise.
   Before trusting a number, explain it: name what limits it ("why not twice as fast?"),
   from a profile taken during the run, and rule out that it measured something else
   (errors, cached or skipped work, code that never ran, noise). (From pstack's
   explain-the-number.)
5. Correctness first: the full test suite still passes. No shortcuts that only make the
   benchmark faster (caching the benchmark's input, skipping work it doesn't check).
6. Report the result: before, after, the workload, and the cost in complexity,
   dependencies, readability or memory.
7. Lock the gain in: add a benchmark or performance budget to CI where practical
   (pytest-benchmark, Lighthouse CI, size-limit, k6 thresholds).

Usual suspects, to confirm by profile: N+1 queries, missing indexes, work inside loops
that could be hoisted or batched, synchronous I/O on a hot path, unbounded caches or
payloads, missing pagination, chatty network calls, oversized client bundles.
