# Playbook: refactoring

1. Tests that cover the behavior must be green before you start. If coverage is thin, add
   characterization tests that pin the current behavior first, including odd cases.
2. Behavior does not change: same outputs, errors, side effects and public API. A behavior
   change is a separate task and a separate commit.
3. Work in small steps (rename, extract, move, inline), running tests after each and
   committing at green points.
4. Prefer automated refactorings (IDE or language-server rename, codemods) over hand edits
   for wide renames.
5. Keep refactor commits separate from feature or fix commits, so each diff is easy to review.
6. Stop when the goal stated at the start is met. Don't widen the refactor on the way;
   note further ideas in STATUS.md.
7. If the change touches the public API, follow the deprecation rules of the project or
   the `library-cli` module.
8. Agents copy the code they find, dead code included. Superseded helpers, old code
   paths and unreachable branches the refactor uncovers go on a list in the report; with
   the user's agreement, delete them in their own commit.
