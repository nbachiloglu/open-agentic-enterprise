# Playbook: product review

Use after a feature or milestone is built (a PLAN.md milestone, or a set of steps the
user can try) and before a release. It checks the result against the quality priorities
and the design review's predictions, then lists improvements for the user to choose
from. Nothing is applied automatically.

## 1. Evidence pack (the implementing mode collects it)

Each item with how it was produced (command, workload, machine, versions):
- Tests and checks: results; `verify-<app>` output if the project has that skill.
- QA: the `qa.md` report, if a QA pass ran.
- Performance: a number for each performance priority (`performance.md`).
- Security: dependency audit, secret scan and static analysis results; any threat from
  the design review that changed.
- UI: screenshots at mobile and desktop widths, if the UI changed.
- Cost: measured or estimated per unit (request, user, month).
Mark what you could not collect as "not measured".

Before a release that users will run, name how it will be verified after it ships:
- a smoke check that runs right after deploy or install, and who looks at it;
- a canary, staged rollout or feature flag for a risky change, with the stop signal;
- error tracking or logs turned on for the new paths;
- the rollback: the command or the previous version, and whether data changes undo.
Missing ones go in the report as risks, not as blockers.

## 2. Predictions against reality

| Metric | Predicted | Actual | Delta | Acceptable? |
|--------|-----------|--------|-------|-------------|
|        |           |        |       |             |

Take the predictions from the ADR's Consequences. If one is off by more than 2x, find
out why before accepting it.

## 3. Fresh-context check

Give a read-only reviewer the evidence pack, PROJECT.md's priorities and the design
review, not your reasoning. It answers yes or no and names the evidence:
- For each ranked priority: does the product meet its threshold?
- Is each cross-cutting concern (security, privacy, observability, cost) addressed?
- Is any requirement in PROJECT.md or PLAN.md not met?
- Can a named part be removed or simplified with every acceptance criterion still
  passing? Name the part.
New feature ideas are not findings: list them apart, under "Ideas", for the user.

## 4. Improvements

| Quality | Evidence | Improvement | Expected gain | Cost | Risk | Reversible? |
|---------|----------|-------------|---------------|------|------|-------------|
|         |          |             |               |      |      |             |

Every row cites evidence from the pack. Sort by gain against cost. The user picks; the
picks become steps in PLAN.md or STATUS.md.

## 5. Report

- Use the shape in `reports.md`.
- If every priority passes and nothing is worth changing, say so plainly.
- A priority that fails blocks the release: fix it, or ship only with the user's
  explicit approval and the gap written down.

(Ideas from Google SRE's production readiness review, AWS Well-Architected reviews and
gstack's plan-versus-reality DX review.)
