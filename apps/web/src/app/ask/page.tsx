'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { api, isAuthenticated, type CitedAnswer, type UploadResponse } from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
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
    return <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>Loading…</main>;
  }

  if (!authed) {
    return (
      <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
        <p>Please <a href="/">log in</a> first.</p>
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
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
      <h1>Ask / RAG</h1>
      <p>Index a document and ask questions over the corpus. Answers cite sources or abstain.</p>

      <section style={card}>
        <h2>Index a document</h2>
        <form onSubmit={handleUpload}>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="doc-title" style={{ display: 'block', marginBottom: 4 }}>
              Title
            </label>
            <input
              id="doc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document title"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="doc-text" style={{ display: 'block', marginBottom: 4 }}>
              Text
            </label>
            <textarea
              id="doc-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Document text"
              rows={5}
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <button type="submit" disabled={loading}>
            {loading ? 'Uploading…' : 'Upload'}
          </button>
        </form>
        {uploadResult && (
          <p style={{ color: 'green', marginTop: 8 }}>
            Indexed as {uploadResult.chunkCount} chunk(s) (document {uploadResult.documentId}).
          </p>
        )}
      </section>

      <section style={card}>
        <h2>Ask a question</h2>
        <form onSubmit={handleAsk} style={{ display: 'flex', gap: 8 }}>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Your question"
            style={{ flex: 1 }}
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Asking…' : 'Ask'}
          </button>
        </form>

        {askResult && (
          <div style={{ marginTop: 12 }}>
            <p style={{ fontWeight: 500 }}>{askResult.answer}</p>
            {askResult.citations.length === 0 ? (
              <p style={{ color: '#64748b', fontStyle: 'italic' }}>
                No matching sources found — the system abstained rather than fabricate.
              </p>
            ) : (
              askResult.citations.map((c) => (
                <blockquote
                  key={c.chunkId}
                  style={{ borderLeft: '3px solid #94a3b8', margin: '8px 0', paddingLeft: 12 }}
                >
                  <strong>{c.documentTitle}</strong>: {c.excerpt}
                </blockquote>
              ))
            )}
          </div>
        )}
      </section>

      {error && <p style={{ color: 'red' }}>{error}</p>}
    </main>
  );
}