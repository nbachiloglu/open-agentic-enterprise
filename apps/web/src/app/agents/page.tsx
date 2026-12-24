'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { api, isAuthenticated, type AgentCard, type DelegationResult } from '@/lib/api';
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

const capabilityBadgeStyle: React.CSSProperties = {
  ...components.badge,
  background: tokens.accent.light,
  color: tokens.accent.primary,
  marginRight: tokens.spacing.xs,
};

const preStyle: React.CSSProperties = {
  fontSize: tokens.font.size.sm,
  background: tokens.surface.background,
  padding: tokens.spacing.sm,
  borderRadius: tokens.radius.sm,
  overflow: 'auto',
  fontFamily: tokens.font.family.mono,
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
      <h1 style={{ marginTop: 0 }}>Agents</h1>
      <p style={{ color: tokens.text.secondary }}>Registered agent cards and A2A delegation.</p>

      <h2>Agent cards</h2>
      {loading && <p style={{ color: tokens.text.secondary }}>Loading…</p>}
      {error && (
        <p style={{ color: tokens.status.failed.text, fontSize: tokens.font.size.sm }}>
          {error}
        </p>
      )}

      {!loading && agents.length === 0 && !error && (
        <p style={{ color: tokens.text.secondary }}>No agents registered.</p>
      )}

      {agents.map((agent) => (
        <section key={agent.id} style={components.card}>
          <h3 style={{ margin: `0 0 ${tokens.spacing.sm}px` }}>{agent.name}</h3>
          <p
            style={{
              fontSize: tokens.font.size.sm,
              color: tokens.text.secondary,
              margin: `0 0 ${tokens.spacing.xs}px`,
            }}
          >
            v{agent.version} · ID:{' '}
            <code style={{ fontFamily: tokens.font.family.mono }}>{agent.id}</code>
          </p>
          {agent.capabilities.length > 0 && (
            <p style={{ fontSize: tokens.font.size.sm, margin: `0 0 ${tokens.spacing.xs}px` }}>
              Capabilities:{' '}
              {agent.capabilities.map((c) => (
                <span key={c} style={capabilityBadgeStyle}>
                  {c}
                </span>
              ))}
            </p>
          )}
          <p style={{ fontSize: tokens.font.size.sm, color: tokens.text.tertiary, margin: 0 }}>
            Budget: max {agent.maxBudget.maxSteps} steps, {agent.maxBudget.maxWallTimeMs}ms
          </p>
          <button
            type="button"
            onClick={() => fillFromCard(agent)}
            className="relay-btn-secondary"
            style={{ ...components.button.secondary, marginTop: tokens.spacing.sm }}
          >
            Use this card
          </button>
        </section>
      ))}

      <section style={components.card}>
        <h2 style={{ marginTop: 0 }}>Delegate work</h2>
        <form onSubmit={handleDelegate}>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="from-agent" style={labelStyle}>
              From agent ID
            </label>
            <input
              id="from-agent"
              value={fromAgentId}
              onChange={(e) => setFromAgentId(e.target.value)}
              placeholder="Source agent UUID"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="to-agent" style={labelStyle}>
              To agent ID
            </label>
            <input
              id="to-agent"
              value={toAgentId}
              onChange={(e) => setToAgentId(e.target.value)}
              placeholder="Target agent UUID"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="capability" style={labelStyle}>
              Capability
            </label>
            <input
              id="capability"
              value={capability}
              onChange={(e) => setCapability(e.target.value)}
              placeholder="e.g. expense.report"
              className="relay-input"
              style={components.input}
              required
            />
          </div>
          <div style={{ marginBottom: tokens.spacing.sm }}>
            <label htmlFor="deleg-input" style={labelStyle}>
              Input (JSON)
            </label>
            <textarea
              id="deleg-input"
              value={delegInput}
              onChange={(e) => setDelegInput(e.target.value)}
              rows={3}
              className="relay-textarea"
              style={{ ...components.input, fontFamily: tokens.font.family.mono, resize: 'vertical' }}
              required
            />
          </div>
          <div style={{ display: 'flex', gap: tokens.spacing.sm, marginBottom: tokens.spacing.sm }}>
            <div style={{ flex: 1 }}>
              <label htmlFor="max-steps" style={labelStyle}>
                Max steps
              </label>
              <input
                id="max-steps"
                type="number"
                value={maxSteps}
                onChange={(e) => setMaxSteps(e.target.value)}
                min={1}
                max={100}
                className="relay-input"
                style={components.input}
                required
              />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="max-time" style={labelStyle}>
                Max wall time (ms)
              </label>
              <input
                id="max-time"
                type="number"
                value={maxWallTimeMs}
                onChange={(e) => setMaxWallTimeMs(e.target.value)}
                min={1}
                max={600000}
                className="relay-input"
                style={components.input}
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={delegLoading}
            className="relay-btn"
            style={components.button.primary}
          >
            {delegLoading ? 'Delegating…' : 'Delegate'}
          </button>
        </form>

        {delegResult && (
          <div style={{ marginTop: tokens.spacing.md }}>
            <p>
              Result:{' '}
              <span
                style={{
                  color: delegResult.ok
                    ? tokens.status.completed.text
                    : tokens.status.failed.text,
                  fontWeight: tokens.font.weight.semibold,
                }}
              >
                {delegResult.ok ? 'OK' : 'Failed'}
              </span>
            </p>
            {delegResult.reason && (
              <p style={{ color: tokens.status.failed.text, fontSize: tokens.font.size.sm }}>
                {delegResult.reason}
              </p>
            )}
            {delegResult.data !== undefined && <pre style={preStyle}>{JSON.stringify(delegResult.data, null, 2)}</pre>}
          </div>
        )}
      </section>
    </main>
  );
}