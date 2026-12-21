# Module: infrastructure as code, CI/CD and deploys
Standards: HashiCorp recommended practices, GitHub Actions security hardening, SLSA.

## Infrastructure as code
- All infrastructure is code (Terraform/OpenTofu, Pulumi, CDK, Bicep). No console changes;
  report drift you find.
- `plan`/`preview` is the check. `apply` is always a gate: summarize counts to add,
  change and destroy, and call out every destroy or replace.
- Remote state with locking. Never commit state files or variable files with secrets.
- Pin provider and module versions; commit the lock file.
- Least-privilege IAM; a wildcard action or resource needs a recorded decision.
- Tag every resource (project, environment, owner). Estimate the cost of new resources
  (e.g. Infracost); going over the PROJECT.md budget is a gate.
- Same modules for every environment; only variables differ.
- Run `fmt`, `validate`, tflint and `trivy config` or Checkov (tfsec is now part of Trivy).

## CI/CD
- CI runs the same commands as PROJECT.md: lint, typecheck, test, build, scans.
- Pin third-party actions by commit SHA; minimal `permissions:` for the token; OIDC to the
  cloud instead of long-lived keys.
- Untrusted input (PR titles, branch names, issue text) never goes straight into `run:`
  through `${{ }}`; pass it through `env:` and quote it. Don't run pull-request code in
  `pull_request_target` or `workflow_run` jobs; treat artifacts from fork runs as untrusted.
- AI steps in workflows (PR review, issue triage) get no secrets and a read-only token.
- Secrets only from the CI secret store, never printed. Shell steps use `set -euo pipefail`.
- Cache dependencies keyed on the lockfile.
- Build an artifact once and promote it; every deploy has a known rollback. Production
  deploys go through a protected environment with required reviewers.
- The first deploy to a public or production target is a gate.
- Production releases get an SBOM and signed artifacts with provenance.
