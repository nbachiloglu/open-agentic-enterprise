# Playbook: planning

1. For a new product, feature or significant change, challenge the problem before
   planning the solution. Skip this for small changes and for decisions the user has
   already made. Ask these together, each with your recommended answer (§11):
   - Who exactly needs this, and what do they do today instead? What does that cost them?
   - What evidence shows they want it: something they did, not something they said?
   - What is the smallest version that is useful on its own?
   - Is there a simpler change, or an existing tool, that solves most of it?
   (Adapted from gstack's `/office-hours` questions.)
2. Restate the goal in one sentence and list what is explicitly **out of scope**.
   For an ambiguous requirement, write 2 or 3 concrete scenarios
   (`Given/When/Then`) that tell its readings apart, and ask the user to pick, with
   your recommendation, in the same message as any other question (§11).
3. Turn each requirement into acceptance criteria that a check can prove:
   `Given <state>, when <action>, then <observable result>`.
4. List unknowns. Resolve each from the code or docs; ask only about what is left.
   For a significant plan (a hard-to-undo decision or a multi-commit feature), run the
   design review (`design-review.md`) now, before breaking the work into steps.
5. Break the work into steps that each fit in one commit and each end in a check:
   `step -> files -> check command -> expected result`.
   - Slice vertically: each step is a thin path through every layer it needs (data,
     logic, interface, test) that can be shown or checked on its own.
   - Give each step its `blocked by` list; a step with no blockers can start now.
   - Exception: a wide mechanical change (rename a column, retype a shared symbol) goes
     expand (add the new form beside the old), migrate callers in batches that each stay
     green, then contract (delete the old form). (From Matt Pocock's `to-tickets`.)
6. Put risky or uncertain steps first (spike them), so a dead end shows up early.
7. Name the riskiest assumption and how you will know quickly if it is wrong.
8. Estimate cost when it matters (LLM calls, cloud resources, compute) and compare with
   the budget in PROJECT.md.
9. Save the plan to `PLAN.md` (or the task section of STATUS.md), not only the chat, so a
   later session or a reviewer can use it. For work longer than one session, keep the
   steps there as a checklist with their blockers; each session takes the next unblocked
   step.
10. Keep the plan short: if it is longer than the change, cut it.
