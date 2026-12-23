'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { api, isAuthenticated, clearToken } from '@/lib/api';

const linkStyle: React.CSSProperties = {
  textDecoration: 'none',
  color: '#334155',
  fontWeight: 500,
  fontSize: 14,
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
          style={
            pathname === v.href
              ? { ...linkStyle, fontWeight: 700, textDecoration: 'underline' }
              : linkStyle
          }
        >
          {v.label}
        </Link>
      ))}
      <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
        {signedIn === null ? null : signedIn ? (
          <>
            <span style={{ fontSize: 13, color: '#475569' }}>{role}</span>
            <button type="button" onClick={handleLogout} style={{ fontSize: 13 }}>
              Log out
            </button>
          </>
        ) : (
          <Link href="/" style={linkStyle}>
            Login
          </Link>
        )}
      </span>
    </>
  );
}