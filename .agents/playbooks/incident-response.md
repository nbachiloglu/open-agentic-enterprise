# Playbook: incident response

Use when production is down, degraded or causing harm. Rolling back, deploying, scaling,
failing over, changing production config and messaging people are gates (global rules
§11): propose them with your recommendation and act once the user agrees, unless
PROJECT.md's Gates already allow that action. (Adapted from Google SRE incident response
and blameless postmortems.)

## 1. Declare

- **SEV1:** service down, data loss or a security breach.
- **SEV2:** degraded performance or a partial outage.
- **SEV3:** minor issue, no user impact yet.
State the severity, the impact (who is affected, how badly) and when it started.

## 2. Stabilize

Mitigate first, diagnose second. Propose the fastest safe option:
- Roll back to the last known good deploy.
- Turn the feature flag off.
- Rate-limit or circuit-break the failing path.
- Scale up, or fail over to a standby.
Stop the bleeding; don't polish the fix.

## 3. Communicate

Draft the updates for the user to send: what is broken, what is being done, when the
next update comes. SEV1 at once, SEV2 within an hour, on the project's own channel
(status page, chat, email). Never post anything yourself unless the user asks.

## 4. Diagnose

Follow `debugging.md` for the root cause. Preserve evidence before it rotates: logs with
correlation IDs, traces and metrics from the incident window, deploy history and recent
changes (`git log --oneline -20`), infrastructure events and config changes.

## 5. Resolve

- Fix the root cause with a test that would have caught it.
- Verify the fix in staging or a canary before the full rollout (a gate, as above).
- Confirm the service is fully back: health checks, user-reported symptoms gone.
- Remove temporary mitigations only once the fix is confirmed stable.

## 6. Postmortem

Blameless: about systems and process, not people. Save to
`docs/postmortems/NNNN-title.md`:
- Timeline in UTC: detected, mitigated, resolved.
- Impact: duration, users affected, data lost.
- Root cause (one technical paragraph) and contributing factors.
- What went well.
- Action items, each with an owner, a due date and a tracking link.

## 7. Follow up

Track the action items in STATUS.md or the issue tracker, with a dated re-check two
weeks out. If the same root cause appears twice, take it to a design review
(`design-review.md`).
