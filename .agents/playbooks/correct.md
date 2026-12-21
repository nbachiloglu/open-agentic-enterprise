# Playbook: turning repeated mistakes into checks

A mistake that happened once is a note; one that happened twice is a missing check. Mine
the project's history for repeated mistakes and give each kind an enforcer, so the next
agent cannot repeat it. Rules in prose are requests; checks are consequences. (Adapted
from pstack's `/correct`, MIT, Lauren Tan.)

Run it when the user says a mistake keeps coming back, after a `/retro`, or on request.
Mining costs tokens: run it when there is a signal, not every session.

## 1. Mine the history
Collect candidates, recording for each what happened, where, and how often:
- Fix and revert commits: `git log --oneline -i -E --grep='revert|fix|hotfix' -n 200`,
  then `git log -p` on the files fixed more than twice.
- Review findings that led to a change (PR comments, review reports).
- `STATUS.md` notes and blocked items; rules in PROJECT.md that keep being broken.
- Comments that justify a workaround: sleeps, retries, null guards, suppressions, broad
  catches, "TODO: fix properly".

## 2. Group into classes
A class is a kind of mistake, written in one line: "the agent does X where it should do
Y". Act on a class seen twice, or one the code invites (an old pattern next to the new
one that agents will copy).

## 3. Fix each class at the highest level that works
1. **Structure:** one owner for each piece of state, one supported path for each task;
   delete the old path agents copy; hide internals so a wrong import fails.
2. **Types and lint:** make the bad state unrepresentable; otherwise a lint or CI rule
   whose message names the fix ("use `parse_amount()` from money.py for amounts"). A
   rule that only says "don't" invites another workaround. Without a linter rule for it,
   add one to `.agents/checks.conf` (pattern, paths, message; see the kit's pre-commit
   check 5): it warns first; set `mode = block` once it has proven itself.
3. **Tests:** a test that fails on the mistake; fix or delete tests that pass when the
   behavior breaks or fail when only internals change.
4. **Prose:** one line in PROJECT.md, only for a judgment a machine cannot check.

## 4. Ratchet a widespread pattern
When the pattern is already everywhere, fail only when a change adds more: compare the
count with the base branch (the kit's pre-commit skip check works this way), and lower
the count as the code is cleaned.

## 5. Prove each check
A check counts only once it fails on the real past mistake: replay the old commit or
revert its fix on a scratch branch and show the check blocking it. Run the same command
locally and in CI. An exception sits on its own line with a reason and an expiry date,
approved by the user; for skips and suppressions the format is
`allow-skip: <reason> until YYYY-MM-DD` (the kit's pre-commit hook reads it).

## 6. Ship and record
One commit per class, most frequent first; the message names the class and its check.
In PROJECT.md "Project hard rules", keep one line per class: `rule — enforced by
<check>`. A rule with no enforcer yet says `advisory`; when a correction repeats an
advisory rule, it moves up this ladder in the same change. Delete a line once its mistake
can no longer happen.

## Report
Per class: the evidence (commits, counts), the level chosen and why the higher levels
don't work, and the proof that the check fails on the real mistake. List the classes
left as prose, with the reason.
