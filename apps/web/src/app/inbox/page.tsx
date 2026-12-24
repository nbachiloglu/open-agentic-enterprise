'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, ApiRequestError, type InboxItem } from '@/lib/api';
import { tokens, components } from '@/lib/theme';

const mainStyle: React.CSSProperties = {
  maxWidth: 720,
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

const badgeStyle: React.CSSProperties = {
  ...components.badge,
  background: tokens.accent.light,
  color: tokens.accent.primary,
};

export default function InboxPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolving, setResolving] = useState<string | null>(null);

  // Send-to-triage form (design spec 2.4, roadmap check 1d)
  const [source, setSource] = useState('dashboard');
  const [triageText, setTriageText] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageNote, setTriageNote] = useState('');

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // GET /api/inbox returns a bare InboxItem[] (design spec Section 3).
      const data = await api.inboxList();
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inbox');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated()) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    fetchItems();
  }, [fetchItems]);

  async function handleResolve(id: string) {
    setResolving(id);
    setError('');
    try {
      await api.inboxResolve(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      // 404 means the item is already gone — re-fetch the list (design spec 2.4).
      if (err instanceof ApiRequestError && err.status === 404) {
        await fetchItems();
      } else {
        setError(err instanceof Error ? err.message : 'Failed to resolve item');
      }
    } finally {
      setResolving(null);
    }
  }

  async function handleTriage(e: FormEvent) {
    e.preventDefault();
    setTriageLoading(true);
    setError('');
    setTriageNote('');
    try {
      const result = await api.triageIngest({ source, text: triageText });
      if ('error' in result) {
        setTriageNote(`Triage rejected: ${result.error}`);
      } else if (result.inboxId) {
        setTriageNote(`Added to inbox (category: ${result.category}).`);
        await fetchItems();
      } else {
        setTriageNote(
          `Auto-routed (category: ${result.category}, confidence: ${(result.confidence * 100).toFixed(0)}%) — not in the inbox.`,
        );
      }
      setTriageText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send to triage');
    } finally {
      setTriageLoading(false);
    }
  }

  if (authed === null) {
    return (
      <main style={{ ...mainStyle, color: tokens.text.secondary }}>Loading…</main>
    );
  }

  if (!authed) {
    return (
      <main style={mainStyle}>
        <p>
          Please <a href="/">log in</a> first.
        </p>
      </main>
    );
  }

  return (
    <main style={mainStyle}>
      <h1 style={{ marginTop: 0 }}>Inbox</h1>
      <p style={{ color: tokens.text.secondary }}>
        Items awaiting human review from the triage agent.
      </p>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Send to triage</h2>
        <form onSubmit={handleTriage}>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="triage-source" style={labelStyle}>
              Source
            </label>
            <input
              id="triage-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. email, chat"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="triage-text" style={labelStyle}>
              Text
            </label>
            <textarea
              id="triage-text"
              value={triageText}
              onChange={(e) => setTriageText(e.target.value)}
              placeholder="Item to classify — vague items land in the inbox"
              rows={3}
              className="relay-textarea"
              style={{ ...components.input, resize: 'vertical' }}
              required
            />
          </div>
          <button
            type="submit"
            disabled={triageLoading}
            className="relay-btn"
            style={components.button.primary}
          >
            {triageLoading ? 'Sending…' : 'Send to triage'}
          </button>
        </form>
        {triageNote && (
          <p style={{ color: tokens.text.secondary, marginTop: tokens.spacing.sm, fontSize: tokens.font.size.sm }}>
            {triageNote}
          </p>
        )}
      </section>

      {loading && <p style={{ color: tokens.text.secondary }}>Loading…</p>}

      {error && (
        <p style={{ color: tokens.status.failed.text, fontSize: tokens.font.size.sm }}>
          {error}
        </p>
      )}

      {!loading && items.length === 0 && !error && (
        <p style={{ color: tokens.text.secondary }}>No open items — inbox is clear.</p>
      )}

      {items.map((item) => (
        <section key={item.id} style={components.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span style={badgeStyle}>{item.category}</span>
              <span
                style={{
                  marginLeft: tokens.spacing.sm,
                  fontSize: tokens.font.size.sm,
                  color: tokens.text.secondary,
                }}
              >
                confidence: {(item.confidence * 100).toFixed(0)}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleResolve(item.id)}
              disabled={resolving === item.id}
              className="relay-btn-secondary"
              style={components.button.secondary}
            >
              {resolving === item.id ? 'Resolving…' : 'Resolve'}
            </button>
          </div>
          <p style={{ marginTop: tokens.spacing.sm }}>{item.text}</p>
          <p style={{ fontSize: tokens.font.size.sm, color: tokens.text.tertiary }}>
            Created: {new Date(item.createdAt).toLocaleString()}
          </p>
        </section>
      ))}
    </main>
  );
}