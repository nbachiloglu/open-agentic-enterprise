'use client';

import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import {
  api,
  isAuthenticated,
  type RunStatus,
  type AuditEvent,
} from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

const statusColors: Record<string, string> = {
  pending: '#f59e0b',
  running: '#3b82f6',
  completed: '#10b981',
  failed: '#ef4444',
  parked: '#6b7280',
};

export default function RunsPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [error, setError] = useState('');

  // Start run form
  const [runName, setRunName] = useState('');
  const [startLoading, setStartLoading] = useState(false);

  // Active run
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<RunStatus | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Dead letters
  const [deadLetters, setDeadLetters] = useState<Record<string, unknown>[]>([]);
  const [dlLoading, setDlLoading] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pollRun = useCallback(
    (runId: string) => {
      stopPolling();
      const poll = async () => {
        try {
          const status = await api.runsStatus(runId);
          setRunStatus(status);
          const audit = await api.runsAudit(runId);
          setAuditEvents(audit.events);
          if (status.status === 'completed' || status.status === 'failed' || status.status === 'parked') {
            stopPolling();
          }
        } catch {
          stopPolling();
        }
      };
      poll();
      pollRef.current = setInterval(poll, 2000);
    },
    [stopPolling],
  );

  useEffect(() => {
    if (!isAuthenticated()) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    return () => stopPolling();
  }, [stopPolling]);

  async function handleStartRun(e: FormEvent) {
    e.preventDefault();
    setStartLoading(true);
    setError('');
    try {
      const runId = crypto.randomUUID();
      const result = await api.runsStart({
        id: runId,
        name: runName,
        steps: [{ id: 'step-1', name: 'demo-step' }],
        budgets: { maxSteps: 10, maxWallTimeMs: 30000 },
      });
      setActiveRunId(result.runId);
      setRunName('');
      pollRun(result.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start run');
    } finally {
      setStartLoading(false);
    }
  }

  async function handleLoadDeadLetters() {
    setDlLoading(true);
    setError('');
    try {
      const data = await api.runsDeadLetters();
      setDeadLetters(data.entries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dead letters');
    } finally {
      setDlLoading(false);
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
      <h1>Runs</h1>
      <p>Start orchestrator runs, monitor status, view audit trails, and inspect dead letters.</p>

      <section style={card}>
        <h2>Start a run</h2>
        <form onSubmit={handleStartRun} style={{ display: 'flex', gap: 8 }}>
          <input
            value={runName}
            onChange={(e) => setRunName(e.target.value)}
            placeholder="Run name"
            style={{ flex: 1 }}
            required
          />
          <button type="submit" disabled={startLoading}>
            {startLoading ? 'Starting…' : 'Start'}
          </button>
        </form>
      </section>

      {activeRunId && runStatus && (
        <section style={card}>
          <h2>Run: {activeRunId}</h2>
          <p>
            Status:{' '}
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 4,
                fontSize: 12,
                fontWeight: 600,
                color: 'white',
                background: statusColors[runStatus.status] ?? '#6b7280',
              }}
            >
              {runStatus.status}
            </span>
          </p>
          {runStatus.steps.length > 0 && (
            <div>
              <h3>Steps</h3>
              <pre style={{ fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 4, overflow: 'auto' }}>
                {JSON.stringify(runStatus.steps, null, 2)}
              </pre>
            </div>
          )}
        </section>
      )}

      {auditEvents.length > 0 && (
        <section style={card}>
          <h2>Audit trail</h2>
          {auditEvents.map((evt, i) => (
            <div key={i} style={{ borderBottom: '1px solid #e2e8f0', padding: '8px 0' }}>
              <strong>{evt.event}</strong>{' '}
              <span style={{ fontSize: 12, color: '#64748b' }}>
                {new Date(evt.at).toLocaleString()}
              </span>
              {Object.keys(evt.detail).length > 0 && (
                <pre style={{ fontSize: 11, background: '#f8fafc', padding: 4, borderRadius: 4, marginTop: 4 }}>
                  {JSON.stringify(evt.detail, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </section>
      )}

      <section style={card}>
        <h2>Dead letters</h2>
        <button type="button" onClick={handleLoadDeadLetters} disabled={dlLoading}>
          {dlLoading ? 'Loading…' : 'Load dead letters'}
        </button>
        {!dlLoading && deadLetters.length === 0 && (
          <p style={{ color: '#64748b', marginTop: 8 }}>No dead letters (or not yet loaded).</p>
        )}
        {deadLetters.length > 0 && (
          <pre style={{ fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 4, overflow: 'auto', marginTop: 8 }}>
            {JSON.stringify(deadLetters, null, 2)}
          </pre>
        )}
      </section>

      {error && <p style={{ color: 'red' }}>{error}</p>}
    </main>
  );
}