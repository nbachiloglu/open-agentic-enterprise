# Playbook: exploratory QA of a running app

Use the product the way a user does and hunt for defects that tests missed: before a
release, after a large change, or when asked to "QA" or "try" something. Adapted from
gstack's `/qa` (MIT, Garry Tan).

## Charter
- Before probing, write one charter per behavior under test: the contract (what should
  happen), the risk, the entry point (URL, command, endpoint), test data and isolation,
  and when to stop. Save charters in the report.
- Set a budget (time or number of probes). When it runs out, stop and list what was not
  covered; never report uncovered areas as passing.
- Use a local or staging instance and test accounts. Never sign the user out, switch
  their account, or submit forms to a non-local system without asking.

## Probe loop
1. First prove the happy path works: the visible output and the durable effects (rows
   written, files created, messages sent).
2. One probe at a time: one input or interaction, then check the result. Write down why
   you chose the next probe.
3. For each input rule, send one value that breaks only that rule and satisfies all the
   others. Use `qa-worst-case-values.md` for real-world hard values (names, numbers,
   dates, long text, right-to-left, empty and missing fields).
4. On each screen check: every button and link, forms (empty, invalid, long, special
   characters, double submit), navigation in and out (back button, deep links, refresh),
   states (empty, loading, error, overflow), console errors and failed requests,
   keyboard use and focus, mobile width.
5. When something fails, replay the exact same probe from the same starting state before
   touching code, then shrink it to the smallest input that still fails.

## Fixing what you find
- Follow `debugging.md`. Write the smallest test that reproduces the defect (unit for
  logic, integration for state and requests, end-to-end only when smaller tests miss the
  journey) and show it failing before the fix.
- After the fix, rerun the original probe and the happy path next to it. Evidence taken
  before a change no longer counts.

## Report
- Per defect: severity, steps to reproduce, expected vs actual, evidence (screenshot,
  command output, request/response), status (fixed with test, open, not reproduced).
- Severity: **critical** (core flow blocked, data loss, crash), **high** (feature broken,
  no workaround), **medium** (works with a visible problem or workaround), **low**
  (cosmetic).
- End with what was covered, what was not, and the top risks left. Use `reports.md`.
