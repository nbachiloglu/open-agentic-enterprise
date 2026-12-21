# Playbook: git workflow, pull requests and releases

## Choosing the workflow (record it in PROJECT.md)
First look for the project's repository: a `.git` folder here or above it, and its
remote (`git remote -v`).
- It states a workflow (CONTRIBUTING, a rules file, PR templates) or shows one (a
  `develop` or `release/*` branch, a consistent merge style): follow it.
- It has only the default branch and states nothing: choose one below.
- There is none: create it with `git init` (a hosted remote needs the user's account:
  ask), make the first commit on the default branch, and choose one below before the
  first task branch. If it can't be created, ask.

Choose by how the project ships, not by its size: do users run a released version that
must stay stable while the next one is built? No: GitHub Flow. Yes: a develop branch.
The integration branch is the one task branches start from and merge into.
| Workflow | Fits | Shape |
|----------|------|-------|
| GitHub Flow (default) | continuously delivered: web apps, services, scripts, tools without formal releases | integration branch = default branch, always releasable; short-lived branches; PR to merge |
| Trunk-based | mature CI, frequent deploys, feature flags | branches live hours to a day, or small direct commits; incomplete work behind flags |
| Develop branch | explicitly versioned: mobile and desktop apps, libraries, firmware, self-hosted products | `develop`, created once from `main`, is the integration branch for the next version; `main` gets only finished versions (`git merge --no-ff develop` and an annotated tag); a hotfix on `main` is merged into `develop` at once |
| GitFlow / release branches | versioned products that maintain several releases at once | `release/x.y` branches for stabilization and fixes; still short-lived feature branches |

## Branches
- Name: `<type>/<short-description>` with the Conventional Commit types (`feat/`, `fix/`,
  `chore/`, `docs/`, `refactor/`), plus an issue number if the project uses them
  (`fix/123-null-total`).
- Keep branches short-lived (merge within a day or two). Split large work into several
  PRs or hide it behind a feature flag instead of a long-lived branch.
- Branch from the integration branch, not from another task branch; if a task needs
  unmerged work, merge that first.
- Sync with the integration branch often: rebase if the branch was never pushed;
  otherwise merge the integration branch in (no history rewrite of pushed work).

## Commits
- Each commit builds and passes the checks, so `git bisect` works on any commit.
- Conventional Commits: `type(scope): summary`. Summary in the imperative ("add", "fix"),
  no period, at most 72 characters; blank line; body wraps at 72 and explains why and any
  side effects. A breaking change gets `!` after the type and a `BREAKING CHANGE:` footer.
- Footers: `Refs: #123` / `Closes: #123`, `BREAKING CHANGE: ...`, and any attribution
  trailer PROJECT.md requires for AI-assisted work.
- Don't mix formatting-only changes with logic changes; commit them separately.

## Pull requests
- One coherent change per PR, small enough to review well: aim for under about 400
  changed lines (Google's guidance treats ~100 as reasonable and ~1,000 as too large).
  Don't split so finely that a reviewer loses the context of the change.
- Open as a draft early when the direction needs feedback.
- Description: what and why, how it was tested (commands and results), risks and rollback,
  linked issue. Embed the evidence the checks produced (screenshots, recordings,
  transcripts), so the reviewer checks proof before reading the diff.
- Before requesting review: rebase or merge the latest default branch, all checks green,
  fresh-context review done (`code-review.md`).
- Address every review comment with a change or a reply; don't resolve threads silently.

## Before merging: run it the way it will be used
Tests prove the code; a live check proves the change works where it runs. Before a branch
merges into the integration branch:
- Run it as its users will: install it, deploy it to a preview, or drive the app with
  the project's `verify-<app>` skill. The steps are PROJECT.md's "Live check before
  merge"; in a `prototype`, one run of the main path is enough.
- Record in the PR or report what the live check exercised and what it couldn't (another
  OS, a tool or service that isn't available here).
- Work that can't be run anywhere yet doesn't wait on a long-lived branch. It merges only
  if it is off by default (an opt-in option, flag or setting), labelled "not run" in the
  docs and the changelog, and the live check shows nothing changes while it is off.
  Otherwise it stays on its branch, and merging it is the user's call.
- A develop branch doesn't replace this: what merges into `develop` gets the same check,
  and a version going to `main` gets the release verification in `product-review.md`.
- In an autonomous run, `kit-step finish` runs the checks the user pinned and merges
  (`autonomous-runs.md`); under GitHub Flow the run integrates into `plan/<slug>`, which
  the user merges into the default branch at the end.

## Merging
- Merge only through the PR with required checks green, and only when the user allows it.
- Strategy from PROJECT.md. Default: squash merge for short-lived branches, with a
  Conventional Commit title as the squash message. Rebase-merge when every commit on the
  branch is clean and meaningful. Merge commits for release branches and long-lived
  integration branches.
- Delete the branch after it is merged.

## Releases
- Version with SemVer derived from commits (`fix` = patch, `feat` = minor, breaking = major).
- Release from the default branch or a `release/*` branch: annotated tag `vX.Y.Z`,
  changelog generated from commits (release-please, semantic-release, changesets or
  git-cliff). Tags and published releases are gates.
- Hotfix: branch from the released tag or release branch, fix with a test, release a patch,
  then bring the fix back to the default branch.

## Ownership (propose at Setup when the project has several contributors)
- A CODEOWNERS file maps paths to responsible reviewers; critical paths (auth, payments,
  migrations, infrastructure) always have an owner.
- Spread reviews across people instead of always asking the same reviewer.
- When a fresh-context agent reviews (`code-review.md`), the pull request records which
  agent reviewed and the findings it was answered against.

## Repository hygiene (propose at Setup; the user applies repository settings)
- `.gitignore` for the stack, build output, `.env*` and local data; `.gitattributes` for
  line endings; Git LFS for large binaries. Never commit generated files, secrets or data.
- Local hooks with pre-commit, husky or lefthook: formatter, linter, secret scan (gitleaks),
  commit message check (commitlint). With the kit's global `core.hooksPath`, install the
  pre-commit framework with
  `GIT_CONFIG_GLOBAL=/dev/null pre-commit install --hook-type pre-commit --hook-type pre-push`;
  the kit's hooks run it. A tool that sets the repository's own `core.hooksPath` (Husky)
  replaces the kit's hooks there; tell the user before installing one.
- CI runs PROJECT.md's commands on every push and pull request; for GitHub, in
  `.github/workflows/checks.yml` (fill in the two commands and the setup your stack needs):
  ```yaml
  on: [push, pull_request]
  jobs:
    checks:
      runs-on: ubuntu-latest
      steps:
        - uses: actions/checkout@v4
        - run: <Test, all>
        - run: <Lint / typecheck>
  ```
- Protect the default branch: pull request required, required status checks, block force
  pushes and deletion, linear history if squash or rebase merging is used; CODEOWNERS for
  critical paths; signed commits if the organization requires them.
- Dependency updates by Renovate or Dependabot; secret scanning and push protection on.
