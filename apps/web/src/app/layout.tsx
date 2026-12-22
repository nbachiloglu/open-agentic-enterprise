import type { ReactNode } from 'react';
import Link from 'next/link';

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

const linkStyle: React.CSSProperties = {
  textDecoration: 'none',
  color: '#334155',
  fontWeight: 500,
  fontSize: 14,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, background: '#f8fafc' }}>
        <nav style={navStyle}>
          <strong style={{ marginRight: 8 }}>Relay</strong>
          <Link href="/" style={linkStyle}>Login</Link>
          <Link href="/ask" style={linkStyle}>Ask</Link>
          <Link href="/inbox" style={linkStyle}>Inbox</Link>
          <Link href="/approvals" style={linkStyle}>Approvals</Link>
          <Link href="/runs" style={linkStyle}>Runs</Link>
          <Link href="/agents" style={linkStyle}>Agents</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}