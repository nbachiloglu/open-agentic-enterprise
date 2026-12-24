'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, type ApprovalRequest } from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

const statusColors: Record<string, { bg: string; color: string }> = {
  pending: { bg: '#fef3c7', color: '#92400e' },
  approved: { bg: '#d1fae5', color: '#065f46' },
  rejected: { bg: '#fee2e2', color: '#991b1b' },
  expired: { bg: '#e2e8f0', color: '#475569' },
};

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
      <h1>Approvals</h1>
      <p>Side-effecting actions that require human approval before execution.</p>

      <section style={card}>
        <h2>Propose an action</h2>
        <form onSubmit={handlePropose}>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="item-id" style={{ display: 'block', marginBottom: 4 }}>
              Item ID (UUID)
            </label>
            <input
              id="item-id"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              placeholder="e.g. 550e8400-..."
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="tool-name" style={{ display: 'block', marginBottom: 4 }}>
              Tool name
            </label>
            <input
              id="tool-name"
              value={toolName}
              onChange={(e) => setToolName(e.target.value)}
              placeholder="e.g. ticket.update"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="input-json" style={{ display: 'block', marginBottom: 4 }}>
              Input (JSON)
            </label>
            <textarea
              id="input-json"
              value={inputJson}
              onChange={(e) => setInputJson(e.target.value)}
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'monospace' }}
              required
            />
          </div>
          <button type="submit" disabled={proposeLoading}>
            {proposeLoading ? 'Proposing…' : 'Propose'}
          </button>
        </form>
      </section>

      <h2>Pending approvals</h2>
      {loading && <p>Loading…</p>}
      {error && <p style={{ color: 'red' }}>{error}</p>}

      {!loading && approvals.length === 0 && !error && (
        <p style={{ color: '#64748b' }}>No approvals to review.</p>
      )}

      {approvals.map((approval) => {
        const sc = statusColors[approval.status] ?? statusColors.pending!;
        return (
          <section key={approval.id} style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    background: sc.bg,
                    color: sc.color,
                  }}
                >
                  {approval.status}
                </span>
                <span style={{ marginLeft: 8, fontWeight: 500 }}>{approval.toolName}</span>
              </div>
              {approval.status === 'pending' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => handleApprove(approval.id)}
                    disabled={actionLoading === approval.id}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(approval.id)}
                    disabled={actionLoading === approval.id}
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
            <p style={{ marginTop: 8, fontSize: 13, color: '#475569' }}>
              Item: <code>{approval.itemId}</code>
            </p>
            <pre style={{ fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 4, overflow: 'auto' }}>
              {JSON.stringify(approval.input, null, 2)}
            </pre>
            <p style={{ fontSize: 12, color: '#94a3b8' }}>
              Created: {new Date(approval.createdAt).toLocaleString()}
              {approval.decidedBy && ` · Decided by: ${approval.decidedBy}`}
              {approval.executedAt && ` · Executed: ${new Date(approval.executedAt).toLocaleString()}`}
            </p>
          </section>
        );
      })}
    </main>
  );
}