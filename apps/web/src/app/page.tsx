'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, setToken, clearToken, isAuthenticated } from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

export default function LoginPage() {
  const [email, setEmail] = useState('admin@relay.dev');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loggedIn, setLoggedIn] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    setLoggedIn(isAuthenticated());
    setChecking(false);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // best-effort
    }
    clearToken();
    setLoggedIn(false);
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const data = await api.login({ email, password });
      setToken(data.token);
      setLoggedIn(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  }

  if (checking) {
    return <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>Loading…</main>;
  }

  if (loggedIn) {
    return (
      <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
        <h1>Relay</h1>
        <p>Signed in. Navigate to a view using the links above.</p>
        <section style={card}>
          <button type="button" onClick={handleLogout}>
            Log out
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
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