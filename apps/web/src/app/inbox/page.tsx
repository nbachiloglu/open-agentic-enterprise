'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, ApiRequestError, type InboxItem } from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

const badgeStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '2px 8px',
  borderRadius: 4,
  fontSize: 12,
  fontWeight: 600,
  background: '#e0f2fe',
  color: '#0369a1',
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
    return <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>Loading…</main>;
  }

  if (!authed) {
    return (
      <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
        <p>Please <a href="/">log in</a> first.</p>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
      <h1>Inbox</h1>
      <p>Items awaiting human review from the triage agent.</p>

      <section style={card}>
        <h2>Send to triage</h2>
        <form onSubmit={handleTriage}>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="triage-source" style={{ display: 'block', marginBottom: 4 }}>
              Source
            </label>
            <input
              id="triage-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. email, chat"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="triage-text" style={{ display: 'block', marginBottom: 4 }}>
              Text
            </label>
            <textarea
              id="triage-text"
              value={triageText}
              onChange={(e) => setTriageText(e.target.value)}
              placeholder="Item to classify — vague items land in the inbox"
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <button type="submit" disabled={triageLoading}>
            {triageLoading ? 'Sending…' : 'Send to triage'}
          </button>
        </form>
        {triageNote && <p style={{ color: '#64748b', marginTop: 8 }}>{triageNote}</p>}
      </section>

      {loading && <p>Loading…</p>}

      {error && <p style={{ color: 'red' }}>{error}</p>}

      {!loading && items.length === 0 && !error && (
        <p style={{ color: '#64748b' }}>No open items — inbox is clear.</p>
      )}

      {items.map((item) => (
        <section key={item.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span style={badgeStyle}>{item.category}</span>
              <span style={{ marginLeft: 8, fontSize: 12, color: '#64748b' }}>
                confidence: {(item.confidence * 100).toFixed(0)}%
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleResolve(item.id)}
              disabled={resolving === item.id}
            >
              {resolving === item.id ? 'Resolving…' : 'Resolve'}
            </button>
          </div>
          <p style={{ marginTop: 8 }}>{item.text}</p>
          <p style={{ fontSize: 12, color: '#94a3b8' }}>
            Created: {new Date(item.createdAt).toLocaleString()}
          </p>
        </section>
      ))}
    </main>
  );
}