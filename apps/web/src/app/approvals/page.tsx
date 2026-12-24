'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, type ApprovalRequest } from '@/lib/api';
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

/** Status badge style from the shared semantic status map (tokens.status). */
function statusBadgeStyle(status: string): React.CSSProperties {
  const s = tokens.status[status as keyof typeof tokens.status] ?? tokens.status.pending;
  return { ...components.badge, background: s.bg, color: s.text };
}

export default function ApprovalsPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Propose form
  const [itemId, setItemId] = useState('');
  const [toolName, setToolName] = useState('');
  const [inputJson, setInputJson] = useState('{}');
  const [proposeLoading, setProposeLoading] = useState(false);

  const fetchApprovals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // GET /api/approvals returns a bare ApprovalRequest[] (design spec Section 3).
      const data = await api.approvalsList();
      setApprovals(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load approvals');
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
    fetchApprovals();
  }, [fetchApprovals]);

  async function handleApprove(id: string) {
    setActionLoading(id);
    setError('');
    try {
      await api.approvalsApprove(id);
      await fetchApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve');
    } finally {
      setActionLoading(null);
    }
  }

  async function handleReject(id: string) {
    setActionLoading(id);
    setError('');
    try {
      await api.approvalsReject(id);
      await fetchApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject');
    } finally {
      setActionLoading(null);
    }
  }

  async function handlePropose(e: FormEvent) {
    e.preventDefault();
    setProposeLoading(true);
    setError('');
    try {
      let parsedInput: Record<string, unknown>;
      try {
        parsedInput = JSON.parse(inputJson) as Record<string, unknown>;
      } catch {
        setError('Input must be valid JSON');
        setProposeLoading(false);
        return;
      }
      await api.approvalsPropose({ itemId, toolName, input: parsedInput });
      setItemId('');
      setToolName('');
      setInputJson('{}');
      await fetchApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to propose');
    } finally {
      setProposeLoading(false);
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
      <h1 style={{ marginTop: 0 }}>Approvals</h1>
      <p style={{ color: tokens.text.secondary }}>
        Side-effecting actions that require human approval before execution.
      </p>

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Propose an action</h2>
        <form onSubmit={handlePropose}>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="item-id" style={labelStyle}>
              Item ID (UUID)
            </label>
            <input
              id="item-id"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              placeholder="e.g. 550e8400-..."
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="tool-name" style={labelStyle}>
              Tool name
            </label>
            <input
              id="tool-name"
              value={toolName}
              onChange={(e) => setToolName(e.target.value)}
              placeholder="e.g. ticket.update"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="input-json" style={labelStyle}>
              Input (JSON)
            </label>
            <textarea
              id="input-json"
              value={inputJson}
              onChange={(e) => setInputJson(e.target.value)}
              rows={3}
              className="relay-textarea"
              style={{ ...components.input, fontFamily: tokens.font.family.mono, resize: 'vertical' }}
              required
            />
          </div>
          <button
            type="submit"
            disabled={proposeLoading}
            className="relay-btn"
            style={components.button.primary}
          >
            {proposeLoading ? 'Proposing…' : 'Propose'}
          </button>
        </form>
      </section>

      <h2>Pending approvals</h2>
      {loading && <p style={{ color: tokens.text.secondary }}>Loading…</p>}
      {error && (
        <p style={{ color: tokens.status.failed.text, fontSize: tokens.font.size.sm }}>
          {error}
        </p>
      )}

      {!loading && approvals.length === 0 && !error && (
        <p style={{ color: tokens.text.secondary }}>No approvals to review.</p>
      )}

      {approvals.map((approval) => (
        <section key={approval.id} style={components.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span style={statusBadgeStyle(approval.status)}>{approval.status}</span>
              <span style={{ marginLeft: tokens.spacing.sm, fontWeight: tokens.font.weight.medium }}>
                {approval.toolName}
              </span>
            </div>
            {approval.status === 'pending' && (
              <div style={{ display: 'flex', gap: tokens.spacing.sm }}>
                <button
                  type="button"
                  onClick={() => handleApprove(approval.id)}
                  disabled={actionLoading === approval.id}
                  className="relay-btn"
                  style={components.button.primary}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(approval.id)}
                  disabled={actionLoading === approval.id}
                  className="relay-btn-secondary"
                  style={components.button.secondary}
                >
                  Reject
                </button>
              </div>
            )}
          </div>
          <p style={{ marginTop: tokens.spacing.sm, fontSize: tokens.font.size.sm, color: tokens.text.secondary }}>
            Item:{' '}
            <code style={{ fontFamily: tokens.font.family.mono }}>{approval.itemId}</code>
          </p>
          <pre
            style={{
              fontSize: tokens.font.size.sm,
              background: tokens.surface.background,
              padding: tokens.spacing.sm,
              borderRadius: tokens.radius.sm,
              overflow: 'auto',
              fontFamily: tokens.font.family.mono,
            }}
          >
            {JSON.stringify(approval.input, null, 2)}
          </pre>
          <p style={{ fontSize: tokens.font.size.sm, color: tokens.text.tertiary }}>
            Created: {new Date(approval.createdAt).toLocaleString()}
            {approval.decidedBy && ` · Decided by: ${approval.decidedBy}`}
            {approval.executedAt && ` · Executed: ${new Date(approval.executedAt).toLocaleString()}`}
          </p>
        </section>
      ))}
    </main>
  );
}