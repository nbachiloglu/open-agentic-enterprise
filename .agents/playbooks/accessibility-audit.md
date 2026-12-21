# Playbook: accessibility audit

For user-facing products before a release, or when asked to audit accessibility.
Target: the WCAG 2.2 level in PROJECT.md, AA if none is set (record that assumption).
Automated tools find only part of the problems, so the manual pass is not optional.

## 1. Scope

List the screens and flows to audit, main user journeys first, with the WCAG level and
any known exclusions.

## 2. Automated pass

Run the tools that fit the stack and save their raw output:
- Web: axe (CLI or browser extension), Lighthouse's accessibility category, WAVE.
- Mobile: Android Accessibility Scanner, Xcode's Accessibility Inspector.
Don't fix anything yet: get the whole picture first.

## 3. Manual pass

- Keyboard only: finish every scoped flow with Tab, Enter, Escape and the arrow keys.
  Every control is reachable, and focus is always visible and never hidden.
- Screen reader: one flow with the platform's reader (VoiceOver, NVDA, TalkBack). Are
  controls labeled and announced sensibly?
- Zoom to 200%, and a 320 px wide viewport: nothing clips or needs sideways scrolling.
- Contrast: 4.5:1 for text (3:1 for large text), 3:1 for controls and graphics.
- Targets at least 24 by 24 CSS pixels (the mobile module sets 44pt/48dp).
- Motion: nothing moves on its own without a reduced-motion alternative.

## 4. Record each finding

WCAG criterion (for example 1.4.3 Contrast), severity (blocker, major, minor), evidence
(screenshot or tool output) and the suggested fix.

## 5. Fix

The smallest change that resolves each finding. Rerun the automated pass afterwards:
fixes often break another criterion.

## 6. Report

Pass or fail per scoped criterion, what was fixed, what remains, and the reason for
every exception, in the shape of a conformance report. Never call a product accessible
without the evidence.

## 7. Keep it

Add the automated pass to CI where practical (axe in Playwright or Cypress is cheap).
New features get at least the automated pass before merge.
