# Playbook: autonomous runs

A run works through a plan the user approved, step by step, without asking, and ends in
one report. The agent pushes only the integration branch, through `kit-step push`; the
default branch, tags and the rest of AGENTS.md §6's list stay with the user.

## Before the run
- The plan has a done-check per step (`step -> check`); the user approved it.
- The user pinned the checks in `~/.agents/repos.conf`: `runCheck` (tests and lint) and,
  if the project has one, `liveCheck` (a run in a sandbox: scratch HOME, preview deploy,
  `verify-<app>`). Without `runCheck` there is no run: ask for it with the plan. Both
  run in a clean checkout of the commit, without ignored files (`node_modules`, `.venv`,
  `.env`), so each installs what it needs (`npm ci && npm test`); try it once before the
  run starts.
- The integration branch: `develop`, or under GitHub Flow `plan/<slug>`, which `kit-step`
  creates from the default branch.

## Each step
1. `sh ~/.agents/tools/kit-step.sh start <into> <type>/<slug>`
2. The loop (AGENTS.md §4): change, run the project's checks, read the failures, fix.
   Commit as you go.
3. `sh ~/.agents/tools/kit-step.sh finish <into>`. It rebases, runs the pinned checks in
   a clean copy of the commit and fast-forwards `<into>`. On exit 3 (conflict) the
   rebase is left open: resolve the files it names, `git add` them,
   `GIT_EDITOR=true git rebase --continue` (the tool may ask the user first), finish
   again; or `git rebase --abort` and record the step under Blocked. On 4 (checks
   failed) back to the loop, unless it fails only for lack of an ignored file (then the
   pinned check needs changing: ask); 5 (refs moved) find out why before retrying;
   2 (refused) read the message, don't work around it.
4. `sh ~/.agents/tools/kit-step.sh push <into>`, unless PROJECT.md's Git workflow says
   the agent doesn't push. It pushes `<into>` alone, never forced; on exit 7 (push
   failed: read git's message) stop pushing and put it under Blocked.
5. One line in STATUS.md: the step, its commit, what its checks covered.

Never `git push` yourself, commit on `<into>`, run `git merge` or start a `git rebase`
(only `--continue` or `--abort` the one `kit-step` left open), or change the pinned checks.

## Blocked
When AGENTS.md §4 stops a step, or it needs a decision, an account or a secret: write it
under `Blocked` in STATUS.md, go on with the steps that don't depend on it, and stop only
when nothing else can move.

## End report
The shape in `reports.md`, plus:
- `sh ~/.agents/tools/kit-step.sh report <into>`: what merged, and any commit that
  skipped the gate.
- Every test, build or CI file the run changed: the checks ran that code.
- Per step, whether the live check ran; "not run" where it didn't.
- Every open question, at once. Then wait for the user to review and merge into the
  default branch.
