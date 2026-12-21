# Module: Kubernetes
Standards: Kubernetes Pod Security Standards (restricted), CIS Kubernetes Benchmark.

- Read-only `kubectl` is fine. Anything that changes a shared cluster (`apply`, `delete`,
  `edit`, `scale`, `rollout restart`, `helm install/upgrade`) is a gate; the normal path
  is git, then GitOps or CI.
- Validate before committing: `kubeconform`, `kubectl apply --dry-run=server`,
  `kubectl diff`, `helm lint`, `helm template`.
- Images by immutable tag or digest, never `:latest`, from trusted registries.
- Every container has CPU and memory requests and a memory limit. Namespaces have a
  ResourceQuota and LimitRange.
- Readiness gates traffic; liveness restarts a stuck process and never checks
  dependencies; a startup probe covers slow starts.
- Namespaces enforce Pod Security `restricted`. Pods set `runAsNonRoot: true`,
  `allowPrivilegeEscalation: false`, drop ALL capabilities, seccomp `RuntimeDefault`,
  `readOnlyRootFilesystem: true`. No privileged pods, `hostPath`, `hostNetwork` or
  `hostPID` without a recorded decision.
- No plain Secrets in git: External Secrets, Sealed Secrets or SOPS.
- Critical workloads: at least 2 replicas, a PodDisruptionBudget, topology spread; an HPA
  when load varies.
- NetworkPolicy default-deny, then allow only needed flows.
- One ServiceAccount per workload with minimal RBAC; `automountServiceAccountToken: false`
  unless the pod calls the API.
- `app.kubernetes.io/*` labels; one namespace per environment or team.
- Handle SIGTERM within `terminationGracePeriodSeconds`; document the rollback command
  for each release.
