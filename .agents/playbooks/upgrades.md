# Playbook: dependency and runtime upgrades

1. Upgrade on its own branch, never mixed with feature work. Prioritize versions with
   security advisories and runtimes or frameworks near end of life (check endoflife.date).
2. Read the changelog and migration guide for every version you cross, and list the
   breaking changes that apply to this code (search for the affected APIs with `rg`).
3. One major version (or one package) at a time: upgrade, fix, run the full suite and
   build, commit. Then the next one.
4. Review the lockfile diff: unexpected new packages, removed packages and changed
   transitive dependencies are worth a line in the report.
5. Replace deprecated APIs the upgrade warns about now, while the context is fresh.
6. Don't pin a dependency back or add an override to silence a conflict without a line in
   DECISIONS.md saying why and when to remove it.
7. Run the security and license scans the project uses after the upgrade.
8. Report: from/to versions, breaking changes handled, anything deferred.
