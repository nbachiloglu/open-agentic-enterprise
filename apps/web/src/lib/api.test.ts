import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  api,
  ApiRequestError,
  setToken,
  clearToken,
  isAuthenticated,
} from './api';

/**
 * Client tests against a mocked fetch (no network, deterministic).
 * Covers the response-shape corrections from the dashboard design spec
 * Section 3 and the 401 token-clearing behavior (AC2).
 */

interface FakeResponse {
  ok: boolean;
  status: number;
  body: unknown;
}

function mockFetch(response: FakeResponse): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async () => ({
    ok: response.ok,
    status: response.status,
    json: async () => response.body,
  }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Minimal sessionStorage stub (vitest runs in node by default). */
function stubSessionStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  // api.ts guards token access with `typeof window === 'undefined'`;
  // stub window so the node test environment behaves like the browser.
  vi.stubGlobal('window', globalThis);
  return store;
}

beforeEach(() => {
  stubSessionStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('auth token handling', () => {
  it('setToken/clearToken/isAuthenticated round-trip through sessionStorage', () => {
    expect(isAuthenticated()).toBe(false);
    setToken('tok-123');
    expect(isAuthenticated()).toBe(true);
    clearToken();
    expect(isAuthenticated()).toBe(false);
  });

  it('sends the Bearer header when a token is present', async () => {
    setToken('tok-123');
    const fetchMock = mockFetch({ ok: true, status: 200, body: [] });
    await api.inboxList();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toMatch(/\/api\/inbox$/);
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer tok-123');
  });

  it('clears the token when the API answers 401 (AC2)', async () => {
    setToken('expired-token');
    mockFetch({ ok: false, status: 401, body: { statusCode: 401, message: 'not authenticated' } });
    await expect(api.inboxList()).rejects.toThrow(ApiRequestError);
    expect(isAuthenticated()).toBe(false);
  });

  it('throws ApiRequestError with the API message on non-ok responses', async () => {
    mockFetch({ ok: false, status: 403, body: { statusCode: 403, message: 'insufficient role' } });
    await expect(api.inboxList()).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 403,
      message: 'insufficient role',
    });
  });

  it('exposes status on ApiRequestError so callers can branch on 404/401', async () => {
    // The inbox resolve flow branches on `err instanceof ApiRequestError &&
    // err.status === 404`; the home page on `err.status === 401`.
    mockFetch({ ok: false, status: 404, body: { statusCode: 404, message: 'Inbox item not found' } });
    const err = await api.inboxResolve('missing').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).status).toBe(404);
  });
});

describe('response-shape corrections (design spec Section 3)', () => {
  it('inboxList returns the bare array from the controller', async () => {
    const items = [
      {
        id: 'i1',
        itemId: 't1',
        category: 'expense',
        confidence: 0.4,
        text: 'refund please',
        status: 'open',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    mockFetch({ ok: true, status: 200, body: items });
    const result = await api.inboxList();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(items);
  });

  it('approvalsList returns the bare array from the controller', async () => {
    const approvals = [
      {
        id: 'a1',
        itemId: '550e8400-e29b-41d4-a716-446655440000',
        toolName: 'tickets.create',
        input: { subject: 'x' },
        status: 'pending',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    mockFetch({ ok: true, status: 200, body: approvals });
    const result = await api.approvalsList();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(approvals);
  });

  it('runsAudit returns the bare array from the controller', async () => {
    const events = [
      { event: 'run.started', runId: 'r1', at: '2026-01-01T00:00:00.000Z', detail: {} },
    ];
    mockFetch({ ok: true, status: 200, body: events });
    const result = await api.runsAudit('r1');
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual(events);
  });

  it('runsDeadLetters returns the bare array from the controller', async () => {
    mockFetch({ ok: true, status: 200, body: [{ id: 'dl1' }] });
    const result = await api.runsDeadLetters();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual([{ id: 'dl1' }]);
  });

  it('runsStatus handles the RunStatusView shape and the {error} variant', async () => {
    mockFetch({
      ok: true,
      status: 200,
      body: { runId: 'r1', status: 'completed', outputs: { steps: 1 } },
    });
    const view = await api.runsStatus('r1');
    expect(view).toEqual({ runId: 'r1', status: 'completed', outputs: { steps: 1 } });

    mockFetch({ ok: true, status: 200, body: { error: 'unknown run' } });
    const unknown = await api.runsStatus('r9');
    expect(unknown).toEqual({ error: 'unknown run' });
  });

  it('runsStart sends no id field (server generates the plan id)', async () => {
    const fetchMock = mockFetch({
      ok: true,
      status: 201,
      body: { runId: 'run-abc', jobId: '1' },
    });
    const result = await api.runsStart({
      name: 'demo',
      steps: [{ id: 'step-1', name: 'demo-step', tool: 'tickets.list' }],
      budgets: { maxSteps: 10 },
    });
    expect(result).toEqual({ runId: 'run-abc', jobId: '1' });
    const [, init] = fetchMock.mock.calls[0]!;
    const sent = JSON.parse((init as RequestInit).body as string) as Record<string, unknown>;
    expect(sent).not.toHaveProperty('id');
    expect(sent['name']).toBe('demo');
  });

  it('triageIngest accepts the {error} 201 response', async () => {
    mockFetch({ ok: true, status: 201, body: { error: 'invalid triage item' } });
    const result = await api.triageIngest({ source: 'x', text: '' });
    expect(result).toEqual({ error: 'invalid triage item' });
  });
});