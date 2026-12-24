import type { ReactNode } from 'react';
import Link from 'next/link';
import { AuthNav } from './components/AuthNav';

export const metadata = {
  title: 'Relay',
  description: 'Spec-driven agentic back-office copilot',
};

const navStyle: React.CSSProperties = {
  display: 'flex',
  gap: 16,
  padding: '12px 24px',
  background: 'white',
  borderBottom: '1px solid #e2e8f0',
  alignItems: 'center',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, background: '#f8fafc' }}>
        <nav style={navStyle}>
          <Link href="/" style={{ textDecoration: 'none', color: 'inherit' }}>
            <strong style={{ marginRight: 8 }}>Relay</strong>
          </Link>
          <AuthNav />
        </nav>
        {children}
      </body>
    </html>
  );
}