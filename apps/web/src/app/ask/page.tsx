'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { api, isAuthenticated, type CitedAnswer, type UploadResponse } from '@/lib/api';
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

export default function AskPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [question, setQuestion] = useState('');
  const [uploadResult, setUploadResult] = useState<UploadResponse | null>(null);
  const [askResult, setAskResult] = useState<CitedAnswer | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setAuthed(isAuthenticated());
  }, []);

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

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await api.upload({ title, text });
      // An empty documentId means the API rejected the body (design spec 2.3).
      if (!result.documentId) {
        setError('Upload rejected — title must be 1–200 chars and text non-empty.');
        return;
      }
      setUploadResult(result);
      setTitle('');
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    setAskResult(null);
    try {
      const result = await api.ask({ question });
      setAskResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ask failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={mainStyle}>
      <h1 style={{ marginTop: 0 }}>Ask / RAG</h1>
      <p style={{ color: tokens.text.secondary }}>
        Index a document and ask questions over the corpus. Answers cite sources or abstain.
      </p>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Index a document</h2>
        <form onSubmit={handleUpload}>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="doc-title" style={labelStyle}>
              Title
            </label>
            <input
              id="doc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document title"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="doc-text" style={labelStyle}>
              Text
            </label>
            <textarea
              id="doc-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Document text"
              rows={5}
              className="relay-textarea"
              style={{ ...components.input, resize: 'vertical' }}
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="relay-btn"
            style={components.button.primary}
          >
            {loading ? 'Uploading…' : 'Upload'}
          </button>
        </form>
        {uploadResult && (
          <p
            style={{
              color: tokens.status.completed.text,
              marginTop: tokens.spacing.sm,
              fontSize: tokens.font.size.sm,
            }}
          >
            Indexed as {uploadResult.chunkCount} chunk(s) (document {uploadResult.documentId}).
          </p>
        )}
      </section>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Ask a question</h2>
        <form onSubmit={handleAsk} style={{ display: 'flex', gap: tokens.spacing.sm }}>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Your question"
            className="relay-input"
            style={{ ...components.input, flex: 1 }}
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="relay-btn"
            style={components.button.primary}
          >
            {loading ? 'Asking…' : 'Ask'}
          </button>
        </form>

        {askResult && (
          <div style={{ marginTop: tokens.spacing.md }}>
            <p style={{ fontWeight: tokens.font.weight.medium }}>{askResult.answer}</p>
            {askResult.citations.length === 0 ? (
              <p style={{ color: tokens.text.secondary, fontStyle: 'italic' }}>
                No matching sources found — the system abstained rather than fabricate.
              </p>
            ) : (
              askResult.citations.map((c) => (
                <blockquote
                  key={c.chunkId}
                  style={{
                    borderLeft: `3px solid ${tokens.border.default}`,
                    margin: `${tokens.spacing.sm}px 0`,
                    paddingLeft: tokens.spacing.md,
                    color: tokens.text.secondary,
                  }}
                >
                  <strong style={{ color: tokens.text.primary }}>{c.documentTitle}</strong>:{' '}
                  {c.excerpt}
                </blockquote>
              ))
            )}
          </div>
        )}
      </section>

      {error && (
        <p style={{ color: tokens.status.failed.text, fontSize: tokens.font.size.sm }}>
          {error}
        </p>
      )}
    </main>
  );
}