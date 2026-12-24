import type { ReactNode } from 'react';
import Link from 'next/link';
import { AuthNav } from './components/AuthNav';
import { tokens } from '@/lib/theme';
import './globals.css';

export const metadata = {
  title: 'Relay',
  description: 'Spec-driven agentic back-office copilot',
};

const navStyle: React.CSSProperties = {
  display: 'flex',
  gap: tokens.spacing.lg,
  padding: `${tokens.spacing.md}px ${tokens.spacing.xl}px`,
  background: tokens.surface.nav,
  borderBottom: `1px solid ${tokens.border.default}`,
  alignItems: 'center',
};

const brandStyle: React.CSSProperties = {
  textDecoration: 'none',
  color: 'inherit',
  marginRight: tokens.spacing.sm,
  fontWeight: tokens.font.weight.bold,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: tokens.font.family.sans,
          margin: 0,
          background: tokens.surface.background,
          color: tokens.text.primary,
        }}
      >
        <nav style={navStyle}>
          <Link href="/" style={brandStyle}>
            Relay
          </Link>
          <AuthNav />
        </nav>
        {children}
      </body>
    </html>
  );
}