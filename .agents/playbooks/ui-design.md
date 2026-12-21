# Playbook: UI design

## Before drawing anything
- Write a short design brief (in `docs/design/BRIEF.md`): audience, the main task per
  screen, 3 to 5 adjectives for the feel, and 3 to 5 things it must not look like.
- Collect 1 to 3 reference screenshots or an existing design system. Use the project's
  design system if one exists; don't invent a second one.

## Constraints that prevent the generic look
- Semantic tokens only (`background`, `surface`, `text`, `text-muted`, `border`,
  `accent`, `danger`...). No raw hex values or one-off sizes in components; enforce with a
  lint rule if possible.
- One type scale with few steps and at most two or three weights; at most two font
  families, subset and preloaded (fonts are a common LCP cost).
- One spacing scale (e.g. 4 or 8 px base). Align to a grid.
- Neutral surfaces; the accent color only marks the primary action or the active state.
- Motion with numbers: duration (usually 150-250 ms for UI) and easing, and honor
  `prefers-reduced-motion`.
- Avoid the usual tells unless the brief asks for them: purple/indigo gradients, the
  default font everywhere, cards inside cards, emoji as icons, decorative badges, filler
  hero sections.
- Use real content or labeled placeholders. Never fake data, testimonials, logos or numbers.

## States and layout
- Design every state: default, hover, focus, active, disabled, loading, empty, error,
  success.
- Content-first hierarchy: the main task is the most visible thing on the screen.
- Mobile and desktop layouts; long text, long names and translated strings don't break.

## Check
- Screenshot every changed screen at mobile and desktop widths, compare with the brief and
  references, list differences, fix, repeat until there are no differences that matter.
- Accessibility rules from `frontend-web.md` or `mobile.md` still apply.
