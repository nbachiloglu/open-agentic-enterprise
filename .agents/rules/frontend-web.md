# Module: web frontend
Standards: WCAG 2.2 AA, Core Web Vitals.

- Use the project's components and design tokens; no hard-coded colors, spacing or fonts.
  For visual or layout work, follow `.agents/playbooks/ui-design.md`.
- Accessibility: semantic elements, a label for every input, alt text, full keyboard use
  with visible focus that isn't hidden by sticky elements, sufficient contrast, targets
  at least 24x24 px, zoom never disabled. Check with axe or Lighthouse; before a
  release, run `.agents/playbooks/accessibility-audit.md`.
- Every async view has loading, empty and error states.
- Server data goes through the project's data-fetching/cache layer, not copied into
  global state. Derive values instead of syncing them.
- Nothing secret in client code or public env vars (`NEXT_PUBLIC_*`, `VITE_*`, ...).
- Avoid raw HTML injection (`innerHTML`, `dangerouslySetInnerHTML`, `v-html`); if
  unavoidable, sanitize with DOMPurify.
- Keep third-party scripts few; load them with Subresource Integrity or self-host them.
- Validate forms on the client for UX and on the server for truth.
- Check bundle-size impact before adding a dependency; lazy-load heavy routes; give
  images explicit sizes and lazy loading.
- Core Web Vitals targets unless PROJECT.md says otherwise: LCP under 2.5 s, INP under
  200 ms, CLS under 0.1. Check with Lighthouse on changed pages.
- Verify visual changes at about 375px and 1280px wide, with a screenshot as the check.
- User-facing text goes in the i18n files if the project has them.
- Tests: component tests for logic; a Playwright (or equivalent) end-to-end test per
  critical flow. Query by role or label, not CSS classes.
- When a script enhances an existing page, the page still works if the script fails.
