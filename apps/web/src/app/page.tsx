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
import { tokens, components } from '@/lib/theme';

const mainStyle: React.CSSProperties = {
  maxWidth: 480,
  margin: '0 auto',
  padding: tokens.spacing.xl,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: tokens.spacing.xs,
  fontSize: tokens.font.size.sm,
  fontWeight: tokens.font.weight.medium,
  color: tokens.text.secondary,
};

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
    return (
      <main style={{ ...mainStyle, color: tokens.text.secondary }}>Loading…</main>
    );
  }

  if (session) {
    return (
      <main style={mainStyle}>
        <h1 style={{ marginTop: 0 }}>Relay</h1>
        <p style={{ color: tokens.text.secondary }}>
          Signed in as {session.email || email} ({session.role}).
        </p>
        <section style={components.card}>
          <h2 style={{ marginTop: 0 }}>Views</h2>
          {VIEWS.map((v) => (
            <p key={v.href} style={{ margin: `${tokens.spacing.sm}px 0` }}>
              <Link
                href={v.href}
                style={{ color: tokens.accent.primary, fontWeight: tokens.font.weight.medium }}
              >
                {v.label}
              </Link>{' '}
              <span style={{ color: tokens.text.secondary, fontSize: tokens.font.size.sm }}>
                — {v.blurb}
              </span>
            </p>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            className="relay-btn-secondary"
            style={components.button.secondary}
          >
            Log out
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={mainStyle}>
      <h1 style={{ marginTop: 0 }}>Relay</h1>
      <p style={{ color: tokens.text.secondary }}>
        Spec-driven agentic back-office copilot — sign in to continue.
      </p>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Sign in</h2>
        <form onSubmit={handleLogin}>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="email" style={labelStyle}>
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@relay.dev"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.md }}>
            <label htmlFor="password" style={labelStyle}>
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Your password"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <button
            type="submit"
            className="relay-btn"
            style={{ ...components.button.primary, width: '100%' }}
          >
            Login
          </button>
        </form>
        {error && (
          <p
            style={{
              color: tokens.status.failed.text,
              marginTop: tokens.spacing.sm,
              fontSize: tokens.font.size.sm,
            }}
          >
            {error}
          </p>
        )}
      </section>
    </main>
  );
}