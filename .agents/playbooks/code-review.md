# Playbook: code review

## Who reviews
- The agent that wrote a change is the weakest reviewer of it. For any non-trivial change,
  review in a fresh context: a subagent (or a new session) that gets only the plan or
  requirements and the diff, with read-only tools.
- If no fresh context is available, say so in the report instead of presenting a
  self-review as independent.

## What to check, in this order
1. Requirements: does the diff do what the plan or acceptance criteria say, all of it, and
   nothing extra? Report these findings apart from the rest, so a diff that follows every
   convention can't hide that it built the wrong thing.
2. Correctness: edge cases, error paths, concurrency, off-by-one, time zones, null/empty.
   - Look past the diff: a new enum value, status or type, or a widened input (new
     format, flag, looser validator), needs every consumer read (switches, filters,
     allowlists, displays). The break is usually in code the diff didn't touch.
   - Check-then-write without a unique constraint or an atomic update: duplicates and
     skipped status transitions under concurrent requests.
3. Tests: do they test the behavior and could they fail? (see `testing.md`)
   - Weakened checks: a test removed, skipped or loosened, a snapshot regenerated
     without its test, a threshold or timeout raised, a lint or type suppression added.
     Each is a blocker unless the diff shows why; the user decides (global rules §5).
4. Security: input validation, authorization, secrets, injection, unsafe defaults.
5. Design fit: matches existing patterns and the ADRs; no new abstraction without need.
   - Simplicity: an abstraction, indirection or option the diff adds that no acceptance
     criterion or quality priority needs. Name the part to remove; it is a should-fix
     when every acceptance criterion still passes without it, otherwise a nit.
6. Operability: logs, errors, config, migrations, rollback; docs and changelog updated.
   Does the change touch an area whose module isn't active (auth, payments, personal
   data, containers, infrastructure, schema, LLM calls)? Then that's a should-fix: name
   the module.
7. Readability last: naming and structure only where it hides a problem. Formatting is the
   linter's job. Count the comment lines the diff adds (a start:
   `git diff | grep -cE '^\+[[:space:]]*(#|//|/\*|\*)'`). Each one must explain an outside quirk and name its source (an issue,
   a doc, a vendor bug); one that restates the code, narrates the change or justifies a
   workaround (a timer, sleep, retry, suppression, broad catch) is a should-fix: ask to
   delete it, or for the root-cause fix or the user's recorded choice (AGENTS.md §3).

## Before reporting no findings
On a non-trivial diff, check these four against the diff and its callers first:
1. Empty and special values: null vs undefined vs empty string vs 0 vs false.
2. Side effects: mutated globals, environment, shared state or default arguments.
3. Call order: callbacks, hooks and cleanup still run in order around early returns and
   thrown errors.
4. Conditions: guards widened or narrowed beyond what the task asked.

For a small diff you don't trust, name the one fact the change is safe because of and
prove it by running code (a script or test that calls the real function), not by
argument. A read-only reviewer writes that script into the finding for the implementer
to run; until it runs, mark the fact unproven.
(Checklist ideas from gstack's `/review` and pstack's `blast-radius`.)

## Output
- One line per finding: `severity | file:line | problem | failure scenario | fix`.
  Severity is `blocker`, `should-fix` or `nit`.
- A blocker or should-fix needs a concrete failure scenario (this input or state leads to
  this wrong result); for a simplicity finding, the part to remove and the criteria that
  still pass without it. Without one, it is at most a nit. This keeps false alarms out.
- A correctness or test blocker or should-fix also carries a reproducing command: a
  failing test, a script or a command with the wrong output it shows. A read-only
  reviewer writes the command; the implementer runs it first. A finding whose command
  doesn't show the failure is dropped, and the report counts the dropped findings.
- Report only findings you can point to in the diff. No praise, no restating the change.
- The implementer fixes each blocker and should-fix, or answers it with a reason; then the
  checks run again.
