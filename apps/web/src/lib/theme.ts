/**
 * Relay design system — three-tier semantic token module.
 *
 * Tier 1 `palette`    raw hex values (the only place hex literals live)
 * Tier 2 `tokens`     semantic names: surface / text / border / accent / status / spacing / font / radius / shadow
 * Tier 3 `components` ready-made React.CSSProperties for card / button / input / badge
 *
 * Usage:
 *   import { tokens, components } from '@/lib/theme';
 *   <section style={components.card}>…</section>
 *   <span style={{ ...components.badge, ...tokens.status.pending }}>pending</span>
 *
 * Full rationale and per-screen specs: docs/design/PROPOSAL.md.
 * Pseudo-class states (:hover/:focus) live in apps/web/src/app/globals.css,
 * which mirrors the accent/status values below — keep both in sync.
 */

// ---------------------------------------------------------------------------
// Tier 1: Raw palette (hex values — the single source for every color)
// ---------------------------------------------------------------------------

export const palette = {
  // Neutrals (gray scale)
  gray50: '#f8fafc',
  gray100: '#f1f5f9',
  gray200: '#e2e8f0',
  gray300: '#cbd5e1',
  gray400: '#94a3b8',
  gray500: '#64748b',
  gray600: '#475569',
  gray700: '#334155',
  gray800: '#1e293b',
  gray900: '#0f172a',

  // Accent (sky blue — current brand color)
  blue50: '#e0f2fe',
  blue100: '#bae6fd',
  blue500: '#0ea5e9',
  blue600: '#0284c7',
  blue700: '#0369a1',

  // Status colors (semantic meanings)
  green50: '#d1fae5',
  green500: '#10b981',
  green700: '#065f46',

  amber50: '#fef3c7',
  amber500: '#f59e0b',
  amber700: '#92400e',

  red50: '#fee2e2',
  red500: '#ef4444',
  red700: '#991b1b',

  // System
  white: '#ffffff',
  black: '#000000',
} as const;

// ---------------------------------------------------------------------------
// Tier 2: Semantic tokens (meaning-based names)
// ---------------------------------------------------------------------------

export const tokens = {
  // Surfaces
  surface: {
    background: palette.gray50,
    card: palette.white,
    cardHover: palette.gray50,
    nav: palette.white,
  },

  // Text
  text: {
    primary: palette.gray900,
    secondary: palette.gray600,
    tertiary: palette.gray400,
    inverse: palette.white,
  },

  // Borders
  border: {
    default: palette.gray200,
    subtle: palette.gray100,
    focus: palette.blue500,
  },

  // Accent
  accent: {
    primary: palette.blue700,
    hover: palette.blue600,
    light: palette.blue50,
    border: palette.blue100,
  },

  // Status (semantic meaning — single map shared by every view)
  status: {
    pending: { bg: palette.amber50, text: palette.amber700 },
    running: { bg: palette.blue50, text: palette.blue700 },
    completed: { bg: palette.green50, text: palette.green700 },
    failed: { bg: palette.red50, text: palette.red700 },
    parked: { bg: palette.gray200, text: palette.gray600 },
    approved: { bg: palette.green50, text: palette.green700 },
    rejected: { bg: palette.red50, text: palette.red700 },
    expired: { bg: palette.gray200, text: palette.gray600 },
  } as const,

  // Spacing (4px base unit)
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    '2xl': 32,
  },

  // Typography
  font: {
    size: {
      xs: 11,
      sm: 12,
      base: 14,
      lg: 16,
      xl: 18,
      '2xl': 24,
    },
    weight: {
      normal: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
    },
    family: {
      sans: 'system-ui, -apple-system, sans-serif',
      mono: 'ui-monospace, "SF Mono", monospace',
    },
  },

  // Border radius
  radius: {
    sm: 4,
    md: 6,
    lg: 8,
    full: 9999,
  },

  // Shadows (subtle elevation)
  shadow: {
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  },
} as const;

// ---------------------------------------------------------------------------
// Tier 3: Component styles (React.CSSProperties)
// ---------------------------------------------------------------------------

export const components = {
  card: {
    background: tokens.surface.card,
    border: `1px solid ${tokens.border.default}`,
    borderRadius: tokens.radius.lg,
    padding: tokens.spacing.lg,
    marginBottom: tokens.spacing.lg,
    boxShadow: tokens.shadow.sm,
  } satisfies React.CSSProperties,

  button: {
    primary: {
      background: tokens.accent.primary,
      color: tokens.text.inverse,
      padding: `${tokens.spacing.sm}px ${tokens.spacing.lg}px`,
      borderRadius: tokens.radius.md,
      border: 'none',
      fontWeight: tokens.font.weight.medium,
      fontSize: tokens.font.size.base,
      cursor: 'pointer',
      transition: 'background 150ms ease',
    } satisfies React.CSSProperties,
    secondary: {
      background: tokens.surface.card,
      color: tokens.text.primary,
      padding: `${tokens.spacing.sm}px ${tokens.spacing.lg}px`,
      borderRadius: tokens.radius.md,
      border: `1px solid ${tokens.border.default}`,
      fontWeight: tokens.font.weight.medium,
      fontSize: tokens.font.size.base,
      cursor: 'pointer',
      transition: 'background 150ms ease',
    } satisfies React.CSSProperties,
  },

  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacing.sm}px ${tokens.spacing.md}px`,
    border: `1px solid ${tokens.border.default}`,
    borderRadius: tokens.radius.md,
    fontSize: tokens.font.size.base,
    fontFamily: tokens.font.family.sans,
    transition: 'border-color 150ms ease',
  } satisfies React.CSSProperties,

  badge: {
    display: 'inline-block',
    padding: `${tokens.spacing.xs}px ${tokens.spacing.sm}px`,
    borderRadius: tokens.radius.sm,
    fontSize: tokens.font.size.xs,
    fontWeight: tokens.font.weight.semibold,
  } satisfies React.CSSProperties,
} as const;