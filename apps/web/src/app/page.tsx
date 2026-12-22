'use client';

import { useState, type FormEvent } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api';

interface Citation {
  chunkId: string;
  documentTitle: string;
  excerpt: string;
}

interface AskResult {
  answer: string;
  citations: Citation[];
}

export default function Home() {
  const [token, setToken] = useState<string>('');
  const [email, setEmail] = useState('admin@relay.dev');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [question, setQuestion] = useState('');
  const [uploadResult, setUploadResult] = useState('');
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const [error, setError] = useState('');

  async function login(e: FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'dev' }),
    });
    if (!res.ok) {
      setError('Login failed');
      return;
    }
    const data = (await res.json()) as { token: string; role: string };
    setToken(data.token);
  }

  async function upload(e: FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch(`${API_URL}/documents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title, text }),
    });
    if (!res.ok) {
      setError(`Upload failed (${res.status})`);
      return;
    }
    const data = (await res.json()) as { documentId: string; chunkCount: number };
    setUploadResult(`Indexed "${title}" as ${data.chunkCount} chunk(s).`);
  }

  async function ask(e: FormEvent) {
    e.preventDefault();
    setError('');
    const res = await fetch(`${API_URL}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question }),
    });
    if (!res.ok) {
      setError(`Ask failed (${res.status})`);
      return;
    }
    setAskResult((await res.json()) as AskResult);
  }

  const card: React.CSSProperties = {
    background: 'white',
    border: '1px solid #e2e8f0',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
  };

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
      <h1>Relay</h1>
      <p>Spec-driven agentic back-office copilot — Phase 1b vertical slice.</p>

      <section style={card}>
        <h2>1. Sign in (dev login)</h2>
        <form onSubmit={login} style={{ display: 'flex', gap: 8 }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" />
          <button type="submit">Login</button>
        </form>
        {token && <p style={{ color: 'green' }}>Signed in.</p>}
      </section>

      <section style={card}>
        <h2>2. Index a document</h2>
        <form onSubmit={upload}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document title"
            style={{ width: '100%', marginBottom: 8 }}
            required
          />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Document text"
            rows={5}
            style={{ width: '100%', marginBottom: 8 }}
            required
          />
          <button type="submit" disabled={!token}>
            Upload
          </button>
        </form>
        {uploadResult && <p style={{ color: 'green' }}>{uploadResult}</p>}
      </section>

      <section style={card}>
        <h2>3. Ask (RAG with citations or abstention)</h2>
        <form onSubmit={ask} style={{ display: 'flex', gap: 8 }}>
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Your question"
            style={{ flex: 1 }}
            required
          />
          <button type="submit" disabled={!token}>
            Ask
          </button>
        </form>
        {askResult && (
          <div style={{ marginTop: 12 }}>
            <p>{askResult.answer}</p>
            {askResult.citations.map((c) => (
              <blockquote
                key={c.chunkId}
                style={{ borderLeft: '3px solid #94a3b8', margin: '8px 0', paddingLeft: 12 }}
              >
                <strong>{c.documentTitle}</strong>: {c.excerpt}
              </blockquote>
            ))}
          </div>
        )}
      </section>

      {error && <p style={{ color: 'red' }}>{error}</p>}
    </main>
  );
}