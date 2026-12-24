'use client';

import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import {
  api,
  isAuthenticated,
  type RunStatusView,
  type AuditEvent,
} from '@/lib/api';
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

const preStyle: React.CSSProperties = {
  fontSize: tokens.font.size.sm,
  background: tokens.surface.background,
  padding: tokens.spacing.sm,
  borderRadius: tokens.radius.sm,
  overflow: 'auto',
  fontFamily: tokens.font.family.mono,
};

/** Status badge style from the shared semantic status map (tokens.status). */
function statusBadgeStyle(status: string): React.CSSProperties {
  const s = tokens.status[status as keyof typeof tokens.status] ?? tokens.status.parked;
  return { ...components.badge, background: s.bg, color: s.text };
}

export default function RunsPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [error, setError] = useState('');

  // Start run form
  const [runName, setRunName] = useState('');
  const [startLoading, setStartLoading] = useState(false);

  // Active run
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runStatus, setRunStatus] = useState<RunStatusView | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // In-flight guard: a slow response (status + audit) must not overlap with
  // the next tick, and the next tick is only scheduled after this one settles.
  const polling = useRef(false);
  // A run just queued may not have a checkpoint yet; tolerate a few
  // "unknown run" answers before surfacing an error (design spec Section 2.6).
  const unknownRunTries = useRef(0);

  // Dead letters
  const [deadLetters, setDeadLetters] = useState<unknown[]>([]);
  const [dlLoading, setDlLoading] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
    polling.current = false;
  }, []);

  const pollRun = useCallback(
    (runId: string) => {
      stopPolling();
      unknownRunTries.current = 0;
      // Recursive setTimeout chain: the next tick is scheduled only after the
      // previous response (status + audit) settles, so slow responses can't
      // overlap and stale status can't render last.
      const poll = async () => {
        if (polling.current) return;
        polling.current = true;
        try {
          const response = await api.runsStatus(runId);
          if ('error' in response) {
            // Not checkpointed yet — a run just queued may not have a
            // checkpoint. Keep polling a couple of times, then fail loudly.
            unknownRunTries.current += 1;
            if (unknownRunTries.current > 3) {
              stopPolling();
              setError(`Run not found after polling: ${response.error}`);
              return;
            }
          } else {
            unknownRunTries.current = 0;
            setRunStatus(response);
            const audit = await api.runsAudit(runId);
            setAuditEvents(audit);
            if (
              response.status === 'completed' ||
              response.status === 'failed' ||
              response.status === 'parked'
            ) {
              stopPolling();
              return;
            }
          }
        } catch (err) {
          // Polling errors surface instead of stopping silently (design spec 2.6).
          stopPolling();
          setError(err instanceof Error ? err.message : 'Failed to poll run status');
          return;
        } finally {
          polling.current = false;
        }
        pollTimer.current = setTimeout(poll, 2000);
      };
      poll();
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
      // POST /api/runs takes no id — the server generates the plan id.
      const result = await api.runsStart({
        name: runName,
        steps: [{ id: 'step-1', name: 'demo-step', tool: 'tickets.list' }],
        budgets: { maxSteps: 10, maxWallTimeMs: 30000 },
      });
      setActiveRunId(result.runId);
      setRunStatus(null);
      setAuditEvents([]);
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
      // GET /api/runs/dead-letters/list returns a bare unknown[] (design spec 3).
      const data = await api.runsDeadLetters();
      setDeadLetters(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dead letters');
    } finally {
      setDlLoading(false);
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
      <h1 style={{ marginTop: 0 }}>Runs</h1>
      <p style={{ color: tokens.text.secondary }}>
        Start orchestrator runs, monitor status, view audit trails, and inspect dead letters.
      </p>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Start a run</h2>
        <form onSubmit={handleStartRun} style={{ display: 'flex', gap: tokens.spacing.sm }}>
          <input
            value={runName}
            onChange={(e) => setRunName(e.target.value)}
            placeholder="Run name"
            className="relay-input"
            style={{ ...components.input, flex: 1 }}
            required
          />
          <button
            type="submit"
            disabled={startLoading}
            className="relay-btn"
            style={components.button.primary}
          >
            {startLoading ? 'Starting…' : 'Start'}
          </button>
        </form>
      </section>

      {activeRunId && runStatus && (
        <section style={components.card}>
          <h2 style={{ marginTop: 0 }}>
            Run:{' '}
            <code style={{ fontFamily: tokens.font.family.mono, fontSize: tokens.font.size.lg }}>
              {activeRunId}
            </code>
          </h2>
          <p>
            Status: <span style={statusBadgeStyle(runStatus.status)}>{runStatus.status}</span>
          </p>
          {runStatus.reason && (
            <p style={{ fontSize: tokens.font.size.sm, color: tokens.text.secondary }}>
              Reason: {runStatus.reason}
            </p>
          )}
          {Object.keys(runStatus.outputs ?? {}).length > 0 && (
            <div>
              <h3>Outputs</h3>
              <pre style={preStyle}>{JSON.stringify(runStatus.outputs ?? {}, null, 2)}</pre>
            </div>
          )}
        </section>
      )}

      {auditEvents.length > 0 && (
        <section style={components.card}>
          <h2 style={{ marginTop: 0 }}>Audit trail</h2>
          {auditEvents.map((evt, i) => (
            <div
              key={i}
              style={{ borderBottom: `1px solid ${tokens.border.default}`, padding: `${tokens.spacing.sm}px 0` }}
            >
              <strong style={{ fontFamily: tokens.font.family.mono, fontSize: tokens.font.size.sm }}>
                {evt.event}
              </strong>{' '}
              <span style={{ fontSize: tokens.font.size.sm, color: tokens.text.secondary }}>
                {new Date(evt.at).toLocaleString()}
              </span>
              {Object.keys(evt.detail).length > 0 && (
                <pre
                  style={{
                    ...preStyle,
                    fontSize: tokens.font.size.xs,
                    padding: tokens.spacing.xs,
                    marginTop: tokens.spacing.xs,
                  }}
                >
                  {JSON.stringify(evt.detail, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </section>
      )}

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Dead letters</h2>
        <button
          type="button"
          onClick={handleLoadDeadLetters}
          disabled={dlLoading}
          className="relay-btn-secondary"
          style={components.button.secondary}
        >
          {dlLoading ? 'Loading…' : 'Load dead letters'}
        </button>
        {!dlLoading && deadLetters.length === 0 && !error && (
          <p style={{ color: tokens.text.secondary, marginTop: tokens.spacing.sm }}>
            No dead letters (or not yet loaded).
          </p>
        )}
        {deadLetters.length > 0 && (
          <pre style={{ ...preStyle, marginTop: tokens.spacing.sm }}>
            {JSON.stringify(deadLetters, null, 2)}
          </pre>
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