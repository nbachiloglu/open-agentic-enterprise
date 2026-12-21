# Playbook: design review

Use for significant plans: hard-to-undo decisions (language or framework, database or
data model, architecture style, public API or contract, auth, hosting, a major
dependency) and features spanning several commits. Skip it for small changes and for
decisions the user has already made. This review is step 4 of `planning.md`: if a
plan is being made, follow that playbook and do this inside it. Write the review into
`PLAN.md` under "Design review", so the reviewer and the product review can read it.

## 1. Options

List at least three candidates before preferring any of them:
- An existing tool, library, service or part of the codebase that solves most of it.
- Buying (SaaS, managed service), or doing nothing.
- At least one found through research (`research.md`), with a dated source, that is
  not just the most familiar choice.
Without web access, write "not researched" and carry that risk into step 3.

## 2. Comparison

One column per option; one row per quality priority from PROJECT.md, then one row per
constraint (budget, platform, license, team skills). No combined score.

| Quality | Option A | Option B | Option C |
|---------|----------|----------|----------|
| <priority 1> | | | |

Mark the evidence in each cell: `doc`, `benchmark`, `spike` or `assumption`. Before
choosing, spike every `assumption` that decides the choice.

## 3. Risk

- Pre-mortem: "It is six months later and this failed. Why?" List at least three
  reasons, each with its mitigation.
- Threat model, four questions: What are we working on? What can go wrong? What are we
  going to do about it? Did we do a good enough job?

## 4. Cross-cutting concerns

One line each for security, privacy, observability and cost; "n/a" needs a reason.

## 5. Choose

- Drop every option that misses a must-have threshold.
- Of the rest, choose the best on the top priority; the next priority breaks a tie. If
  two options stay close, say so and let the user choose.
- Record the choice, the trade-offs accepted and the rejected options in an ADR
  (`docs/adr/`) and one line in DECISIONS.md. Put the predicted numbers (latency,
  throughput, cost, load) under Consequences: the product review checks them. Give the
  ADR a `Check:` line naming what enforces the decision (an import-boundary rule, an API
  snapshot test, a `.agents/checks.conf` rule), or `Check: none: <why>`.

## 6. Fresh-context challenge

Give a read-only reviewer only the requirements, PROJECT.md's priorities and this review,
not your reasoning. It answers yes or no and names the evidence:
- Is there a missing option that beats the choice on the top priorities? Name it.
- Does any deciding cell rest on an `assumption` that was not spiked?
- Is any cross-cutting concern or pre-mortem risk left without a mitigation?
One round. Fix or answer each finding; the user settles close calls.

## 7. Reopen

While building, if evidence contradicts a deciding cell or a prediction, stop and redo
steps 2 and 5 for that decision before going on.

(Ideas from Google's design docs ("alternatives considered"), ATAM's quality-attribute
scenarios, Klein's pre-mortem and the Threat Modeling Manifesto's four questions.)
