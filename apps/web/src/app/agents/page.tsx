'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, type AgentCard, type DelegationResult } from '@/lib/api';

const card: React.CSSProperties = {
  background: 'white',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
};

export default function AgentsPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [agents, setAgents] = useState<AgentCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Delegation form
  const [fromAgentId, setFromAgentId] = useState('');
  const [toAgentId, setToAgentId] = useState('');
  const [capability, setCapability] = useState('');
  const [delegInput, setDelegInput] = useState('{}');
  const [maxSteps, setMaxSteps] = useState('10');
  const [maxWallTimeMs, setMaxWallTimeMs] = useState('30000');
  const [delegLoading, setDelegLoading] = useState(false);
  const [delegResult, setDelegResult] = useState<DelegationResult | null>(null);

  const fetchAgents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.agentsList();
      setAgents(data.agents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agents');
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
    fetchAgents();
  }, [fetchAgents]);

  // Pre-fill the delegation target from the first listed card so the demo
  // "delegate a triage task" is clickable without copying UUIDs (spec 2.7).
  useEffect(() => {
    if (agents.length > 0 && !toAgentId) {
      setToAgentId(agents[0]!.id);
    }
  }, [agents, toAgentId]);

  /** Fill both id fields from a listed card (design spec 2.7 usability note). */
  function fillFromCard(agent: AgentCard) {
    setToAgentId(agent.id);
    setFromAgentId((prev) => prev || agent.id);
    if (agent.capabilities.length > 0) {
      setCapability((prev) => prev || agent.capabilities[0]!);
    }
  }

  async function handleDelegate(e: FormEvent) {
    e.preventDefault();
    setDelegLoading(true);
    setError('');
    setDelegResult(null);
    try {
      let parsedInput: Record<string, unknown>;
      try {
        parsedInput = JSON.parse(delegInput) as Record<string, unknown>;
      } catch {
        setError('Input must be valid JSON');
        setDelegLoading(false);
        return;
      }
      const result = await api.delegate({
        fromAgentId,
        toAgentId,
        capability,
        input: parsedInput,
        budget: {
          maxSteps: parseInt(maxSteps, 10),
          maxWallTimeMs: parseInt(maxWallTimeMs, 10),
        },
      });
      setDelegResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delegation failed');
    } finally {
      setDelegLoading(false);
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
      <h1>Agents</h1>
      <p>Registered agent cards and A2A delegation.</p>

      <h2>Agent cards</h2>
      {loading && <p>Loading…</p>}
      {error && <p style={{ color: 'red' }}>{error}</p>}

      {!loading && agents.length === 0 && !error && (
        <p style={{ color: '#64748b' }}>No agents registered.</p>
      )}

      {agents.map((agent) => (
        <section key={agent.id} style={card}>
          <h3 style={{ margin: '0 0 8px' }}>{agent.name}</h3>
          <p style={{ fontSize: 13, color: '#475569', margin: '0 0 4px' }}>
            v{agent.version} · ID: <code>{agent.id}</code>
          </p>
          {agent.capabilities.length > 0 && (
            <p style={{ fontSize: 13, margin: '0 0 4px' }}>
              Capabilities:{' '}
              {agent.capabilities.map((c) => (
                <span
                  key={c}
                  style={{
                    display: 'inline-block',
                    padding: '2px 6px',
                    borderRadius: 4,
                    fontSize: 11,
                    background: '#e0f2fe',
                    color: '#0369a1',
                    marginRight: 4,
                  }}
                >
                  {c}
                </span>
              ))}
            </p>
          )}
          <p style={{ fontSize: 12, color: '#94a3b8', margin: 0 }}>
            Budget: max {agent.maxBudget.maxSteps} steps, {agent.maxBudget.maxWallTimeMs}ms
          </p>
          <button type="button" onClick={() => fillFromCard(agent)} style={{ marginTop: 8 }}>
            Use this card
          </button>
        </section>
      ))}

      <section style={card}>
        <h2>Delegate work</h2>
        <form onSubmit={handleDelegate}>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="from-agent" style={{ display: 'block', marginBottom: 4 }}>
              From agent ID
            </label>
            <input
              id="from-agent"
              value={fromAgentId}
              onChange={(e) => setFromAgentId(e.target.value)}
              placeholder="Source agent UUID"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="to-agent" style={{ display: 'block', marginBottom: 4 }}>
              To agent ID
            </label>
            <input
              id="to-agent"
              value={toAgentId}
              onChange={(e) => setToAgentId(e.target.value)}
              placeholder="Target agent UUID"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="capability" style={{ display: 'block', marginBottom: 4 }}>
              Capability
            </label>
            <input
              id="capability"
              value={capability}
              onChange={(e) => setCapability(e.target.value)}
              placeholder="e.g. expense.report"
              style={{ width: '100%', boxSizing: 'border-box' }}
              required
            />
          </div>
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="deleg-input" style={{ display: 'block', marginBottom: 4 }}>
              Input (JSON)
            </label>
            <textarea
              id="deleg-input"
              value={delegInput}
              onChange={(e) => setDelegInput(e.target.value)}
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'monospace' }}
              required
            />
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <div style={{ flex: 1 }}>
              <label htmlFor="max-steps" style={{ display: 'block', marginBottom: 4 }}>
                Max steps
              </label>
              <input
                id="max-steps"
                type="number"
                value={maxSteps}
                onChange={(e) => setMaxSteps(e.target.value)}
                min={1}
                max={100}
                style={{ width: '100%', boxSizing: 'border-box' }}
                required
              />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="max-time" style={{ display: 'block', marginBottom: 4 }}>
                Max wall time (ms)
              </label>
              <input
                id="max-time"
                type="number"
                value={maxWallTimeMs}
                onChange={(e) => setMaxWallTimeMs(e.target.value)}
                min={1}
                max={600000}
                style={{ width: '100%', boxSizing: 'border-box' }}
                required
              />
            </div>
          </div>
          <button type="submit" disabled={delegLoading}>
            {delegLoading ? 'Delegating…' : 'Delegate'}
          </button>
        </form>

        {delegResult && (
          <div style={{ marginTop: 12 }}>
            <p>
              Result:{' '}
              <span style={{ color: delegResult.ok ? 'green' : 'red', fontWeight: 600 }}>
                {delegResult.ok ? 'OK' : 'Failed'}
              </span>
            </p>
            {delegResult.reason && <p style={{ color: '#dc2626' }}>{delegResult.reason}</p>}
            {delegResult.data !== undefined && (
              <pre style={{ fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 4, overflow: 'auto' }}>
                {JSON.stringify(delegResult.data, null, 2)}
              </pre>
            )}
          </div>
        )}
      </section>
    </main>
  );
}