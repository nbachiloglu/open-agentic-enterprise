'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { api, isAuthenticated, clearToken } from '@/lib/api';
import { tokens } from '@/lib/theme';

const linkStyle: React.CSSProperties = {
  textDecoration: 'none',
  color: tokens.text.primary,
  fontWeight: tokens.font.weight.medium,
  fontSize: tokens.font.size.base,
};

const activeLinkStyle: React.CSSProperties = {
  ...linkStyle,
  fontWeight: tokens.font.weight.bold,
  textDecoration: 'underline',
  textUnderlineOffset: 4,
};

const VIEWS = [
  { href: '/ask', label: 'Ask' },
  { href: '/inbox', label: 'Inbox' },
  { href: '/approvals', label: 'Approvals' },
  { href: '/runs', label: 'Runs' },
  { href: '/agents', label: 'Agents' },
];

/**
 * Client-side nav shell (design spec 2.2): active-link highlight via
 * usePathname, and the auth state (role + Log out when signed in, Login
 * link when signed out) since layout.tsx is a server component.
 */
export function AuthNav() {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [role, setRole] = useState<string>('');

  useEffect(() => {
    setSignedIn(isAuthenticated());
    setRole(sessionStorage.getItem('relay_role') ?? '');
  }, []);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // best-effort
    }
    clearToken();
    sessionStorage.removeItem('relay_role');
    sessionStorage.removeItem('relay_email');
    setSignedIn(false);
    setRole('');
  }

  return (
    <>
      {VIEWS.map((v) => (
        <Link
          key={v.href}
          href={v.href}
          className="relay-focusable"
          style={pathname === v.href ? activeLinkStyle : linkStyle}
        >
          {v.label}
        </Link>
      ))}
      <span
        style={{
          marginLeft: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: tokens.spacing.md,
        }}
      >
        {signedIn === null ? null : signedIn ? (
          <>
            <span style={{ fontSize: tokens.font.size.sm, color: tokens.text.secondary }}>
              {role}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="relay-btn-secondary"
              style={{ fontSize: tokens.font.size.sm }}
            >
              Log out
            </button>
          </>
        ) : (
          <Link href="/" className="relay-focusable" style={linkStyle}>
            Login
          </Link>
        )}
      </span>
    </>
  );
}