# Module: libraries, SDKs and CLI tools
Standards: SemVer, Keep a Changelog, Command Line Interface Guidelines (clig.dev).

## Libraries and SDKs
- The public API is a contract under SemVer: breaking changes only in a major version,
  with a migration note; deprecate before removing.
- Update `CHANGELOG.md` in the same commit as any user-visible change.
- Minimal runtime dependencies. Libraries declare version ranges; apps pin.
- Every public function has a doc comment with an example, and examples are tested.
- Ship types (type hints, `.d.ts`) and a `LICENSE`.
- Test the oldest and newest supported runtime versions.
- No side effects on import, no global state changes, no printing (configurable logging).

## Command-line tools
- `-h`/`--help` with examples; `--version`.
- Exit 0 on success, non-zero on failure. Results to stdout, messages to stderr.
- `--json` output for scripts; accept `-` for stdin where it makes sense.
- Every prompt has a flag equivalent. Detect a TTY: no prompts, colors or progress bars
  when output is piped; respect `NO_COLOR`.
- Destructive commands support `--dry-run` and confirm unless `--yes` is passed.
- Never print secrets; read them from env vars or files, not flags (flags land in shell
  history).

## Release
- Publishing is a gate. Release from a clean, tested, tagged commit, using the registry's
  trusted publishing (OIDC) with provenance where available, and 2FA on maintainer accounts.
