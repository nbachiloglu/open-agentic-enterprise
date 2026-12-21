# Project: <name>

Filled during Setup (AGENTS.md §2). Keep it under about 80 lines; link to PLAN.md or a
spec for detail.

## Objectives
- <what success looks like, measurable where possible>

## Users
- <who uses it and for what>

## Requirements
- R1: <functional requirement>
- R2: <non-functional requirement with a number: latency, uptime, budget, data size>

## Quality priorities
<!-- The 3-5 qualities that matter most here, ranked, each with a threshold or a
     measurable scenario. Pick from ISO/IEC 25010:2023: functional suitability,
     performance efficiency, compatibility, interaction capability (usability),
     reliability, security, maintainability, flexibility (portability, scalability),
     safety. The design review and the product review check work against this table. -->
| Rank | Quality | Threshold / scenario |
|------|---------|----------------------|
| 1    |         |                      |

Cross-cutting concerns (always apply, whatever the rank): security, privacy,
observability, cost. Note the project's angle on each, or "n/a" with the reason.

## Constraints
- <deadline, budget, platforms, compliance (GDPR, HIPAA, PCI), hosting>

## Stack
- <languages, frameworks, database, hosting>

## Commands
| Purpose          | Command |
|------------------|---------|
| Install          |         |
| Run (dev)        |         |
| Test, all        |         |
| Test, one        |         |
| Lint / typecheck |         |
| Build            |         |

## Patterns
<!-- The file to copy for each common task: agents follow examples more reliably than
     descriptions. The kit's pre-commit warns when a file named here is gone. -->
| Task | Example |
|------|---------|
|      |         |

## Preferred tools
<!-- Agents use tools that are named here far more than ones they must discover.
     Name the non-obvious ones: package manager (uv, pnpm, bun), search (rg),
     formatter, test runner, profiler. -->
- 

## Rigor
`prototype` or `production`

## Relaxed rules
<!-- Global rules this project relaxes, with the reason. §6, §7 and §8 cannot be relaxed. -->
- none

## Active modules
<!-- Chosen from .agents/rules/INDEX.md and approved by the user. -->
| Module | Why |
|--------|-----|
|        |     |

## Gates (ask before)
- <first deploy, publishing, spending, destructive migrations, ...>

## Do not read / do not edit
- <generated, vendored and build paths>

## Git workflow
<!-- The global git hooks read per-repository settings from ~/.agents/repos.conf. If this
     section asks for them, the user runs, in the repository:
       git config -f ~/.agents/repos.conf "repo.$(sh ~/.agents/githooks/kit-checks.sh repo).blockDirectCommits" true
       git config -f ~/.agents/repos.conf "repo.$(sh ~/.agents/githooks/kit-checks.sh repo).commitPattern" conventional -->
- Kit copies in .agents/ (rules, playbooks): committed | excluded locally
- Kit hooks: on | off, core.hooksPath set by <Husky, ...>
- STATUS.md: local (default) | shared, committed (conflicts across branches: each session rewrites it)
- Workflow: github-flow | trunk-based (direct commits allowed: yes/no) | develop-branch | release-branches
- Default branch: main
- Branch names: `<type>/<short-description>`
- Commit format: Conventional Commits (or the project's format)
- Merge strategy: squash | rebase | merge commit
- Pull request required to merge: yes/no; reviewers:
- Live check before merge: <how to run the change as users will: install command,
  preview deploy, `verify-<app>`; what can't be run here>. The user pins the checks in
  `~/.agents/repos.conf`: `runCheck` (run on push and by `kit-step`) and `liveCheck`
- Agent pushes the integration branch in autonomous runs (`kit-step push`): yes | no
- AI attribution trailer on commits: none | `Co-authored-by: ...` | other

## Project hard rules
<!-- One line each: `rule — enforced by <check>`, or `advisory` (playbooks/correct.md). -->
- <rules specific to this project>
