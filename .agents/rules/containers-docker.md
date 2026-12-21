# Module: containers and Docker
Standards: Docker build best practices, CIS Docker Benchmark.

- Base images: official and minimal (slim, distroless, alpine where compatible), pinned by
  tag and digest. Rebuild regularly with `--pull` to pick up security patches.
- Multi-stage builds: compilers and build tools never reach the final image.
- Layer order for caching: copy dependency manifests and install before copying source.
  Package installs combine update and install in one `RUN`, skip recommended packages and
  clear the package cache.
- `COPY`, not `ADD`, unless you need archive extraction.
- `.dockerignore` excludes `.git`, `node_modules`, `.env*`, secrets, local data and builds.
- No secrets in images (ENV, ARG or COPY): BuildKit `--mount=type=secret` at build time;
  environment or secret store at runtime.
- Non-root `USER`; read-only filesystem and dropped capabilities where possible.
- One process per container; exec-form `CMD`/`ENTRYPOINT`; graceful shutdown on SIGTERM.
- `HEALTHCHECK`, or probes when an orchestrator runs it.
- Build once, promote the same image through environments; configure through env vars.
  Logs go to stdout and stderr. Add OCI labels (source, version, revision).
- Lint with hadolint; scan with Trivy, Grype or Docker Scout and fix critical and high
  findings before release. Release images carry SBOM and provenance attestations.
- Compose: named volumes for state, `depends_on` with `condition: service_healthy`,
  resource limits.
- Check: the image builds, the container starts and the health endpoint answers.
