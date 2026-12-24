'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import Link from 'next/link';
import {
  api,
  setToken,
  clearToken,
  isAuthenticated,
  ApiRequestError,
  type LoginResponse,
} from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

const mainStyle: React.CSSProperties = { maxWidth: 720, margin: '0 auto', padding: 24 };

/** Views the signed-in user can jump to (design spec Section 2.1). */
const VIEWS: Array<{ href: string; label: string; blurb: string }> = [
  { href: '/ask', label: 'Ask / RAG', blurb: 'Index a document, ask cited questions.' },
  { href: '/inbox', label: 'Inbox', blurb: 'Items awaiting human review from triage.' },
  { href: '/approvals', label: 'Approvals', blurb: 'Propose, approve or reject actions.' },
  { href: '/runs', label: 'Runs', blurb: 'Orchestrator runs, audit trails, dead letters.' },
  { href: '/agents', label: 'Agents', blurb: 'Agent cards and A2A delegation.' },
];

export default function LoginPage() {
  const [email, setEmail] = useState('admin@relay.dev');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [session, setSession] = useState<{ role: LoginResponse['role']; email: string } | null>(
    null,
  );
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    // Restore the mirrored session (design spec Section 2.1: role/email are
    // mirrored so the guard can show them without a round trip).
    if (isAuthenticated()) {
      const role = sessionStorage.getItem('relay_role');
      const storedEmail = sessionStorage.getItem('relay_email');
      if (role === 'admin' || role === 'approver' || role === 'member') {
        setSession({ role, email: storedEmail ?? '' });
      }
      // Cheap authenticated call: if the API restarted and no longer knows
      // this token, a 401 drops the stale session so the user sees the login
      // form instead of a phantom signed-in state.
      api
        .inboxList()
        .catch((err: unknown) => {
          if (err instanceof ApiRequestError && err.status === 401) {
            clearToken();
            sessionStorage.removeItem('relay_role');
            sessionStorage.removeItem('relay_email');
            setSession(null);
          }
        })
        .finally(() => setChecking(false));
      return;
    }
    setChecking(false);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // best-effort
    }
    clearToken();
    sessionStorage.removeItem('relay_role');
    sessionStorage.removeItem('relay_email');
    setSession(null);
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const data = await api.login({ email, password });
      setToken(data.token);
      sessionStorage.setItem('relay_email', email);
      sessionStorage.setItem('relay_role', data.role);
      setSession({ role: data.role, email });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  if (checking) {
    return <main style={mainStyle}>Loading…</main>;
  }

  if (session) {
    return (
      <main style={mainStyle}>
        <h1>Relay</h1>
        <p>
          Signed in as {session.email || email} ({session.role}).
        </p>
        <section style={card}>
          <h2>Views</h2>
          {VIEWS.map((v) => (
            <p key={v.href} style={{ margin: '8px 0' }}>
              <Link href={v.href} style={{ color: '#334155', fontWeight: 500 }}>
                {v.label}
              </Link>{' '}
              <span style={{ color: '#64748b', fontSize: 13 }}>— {v.blurb}</span>
            </p>
          ))}
          <button type="button" onClick={handleLogout}>
            Log out
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={mainStyle}>
      <h1>Relay</h1>
      <p>Spec-driven agentic back-office copilot — sign in to continue.</p>

      <section style={card}>
        <h2>Sign in</h2>
        <form onSubmit={handleLogin}>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="email" style={{ display: 'block', marginBottom: 4 }}>
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@relay.dev"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 12 }}>
            <label htmlFor="password" style={{ display: 'block', marginBottom: 4 }}>
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <button type="submit">Login</button>
        </form>
        {error && <p style={{ color: 'red', marginTop: 8 }}>{error}</p>}
      </section>
    </main>
  );
}