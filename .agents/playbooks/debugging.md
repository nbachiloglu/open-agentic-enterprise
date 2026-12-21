# Playbook: debugging

1. Reproduce first. Capture the bug as a failing test or a single command, and keep it.
   For a reported bug, reproduce it on the default branch too (in a `git worktree`, not
   by switching away from uncommitted work), so local changes, setup or data aren't the
   cause.
   No reproduction means no fix yet: gather more evidence. Ways to build that loop, in
   rough order: a failing test at the seam that reaches the bug; a curl or HTTP script
   against a dev server; a CLI run diffed against known-good output; a headless browser
   script; a replay of a captured request, payload or event log; a throwaway harness
   around the one code path; a fuzz or property loop for "sometimes wrong"; a bisect
   script between a good and a bad state; the same input through old and new versions,
   diffed. Make it fast and deterministic before going on. (From Matt Pocock's
   `diagnosing-bugs`.)
2. Read the whole error and stack trace once; then work from the first frame in project
   code. Check what changed recently (`git log -p` on the involved files, dependency
   updates, config) before reading code at large.
3. Write 2 or 3 hypotheses, each with the cheapest observation that would rule it out.
   Test the cheapest first.
4. Change one thing at a time; revert experiments that didn't help.
5. If it used to work, bisect: `git bisect run <check>` finds the breaking commit faster
   than reading code.
6. Fix the cause, not the symptom. A try/except, a retry, a sleep or a null check that
   hides the error is not a fix unless the cause really is external.
7. Search for the same mistake elsewhere in the codebase and fix or note those too.
8. Remove temporary logging and debug code before committing.
9. The commit message states the root cause in one line. If the bug came from a wrong
   assumption, add it to DECISIONS.md so it isn't repeated.
10. When two fixes that rest on the same assumption have failed, write the assumption
    down and test it directly before a third fix. (From pstack's attack-the-premise.)
11. The 3-attempt stop in AGENTS.md §4 applies.
