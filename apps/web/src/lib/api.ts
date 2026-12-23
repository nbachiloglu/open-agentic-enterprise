const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api';

// ── Types matching the API contract (openapi.json) ──────────────────────────

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  role: 'admin' | 'approver' | 'member';
}

export interface Citation {
  chunkId: string;
  documentTitle: string;
  excerpt: string;
}

export interface CitedAnswer {
  answer: string;
  citations: Citation[];
}

export interface AskRequest {
  question: string;
  topK?: number;
}

export interface UploadRequest {
  title: string;
  text: string;
}

export interface UploadResponse {
  documentId: string;
  chunkCount: number;
}

export interface TriageIngestRequest {
  source: string;
  text: string;
}

export interface TriageResult {
  itemId: string;
  category: 'expense' | 'access' | 'bug' | 'question' | 'other';
  confidence: number;
  needsHuman: boolean;
  inboxId?: string;
}

/** The triage controller can answer an invalid body with `{ error }` at 201. */
export type TriageIngestResponse = (TriageResult & { inboxId?: string }) | { error: string };

export interface InboxItem {
  id: string;
  itemId: string;
  category: 'expense' | 'access' | 'bug' | 'question' | 'other';
  confidence: number;
  text: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

// GET /api/inbox returns a bare InboxItem[] (controller: Promise<InboxItem[]>).

export interface ApprovalProposeRequest {
  itemId: string;
  toolName: string;
  input: Record<string, unknown>;
}

export interface ApprovalRequest {
  id: string;
  itemId: string;
  toolName: string;
  input: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  executedAt?: string;
}

// GET /api/approvals returns a bare ApprovalRequest[] (pending rows only).

export interface RunPlanStep {
  id: string;
  name: string;
  tool?: string;
  idempotent?: boolean;
  maxAttempts?: number;
}

export interface RunBudgets {
  maxSteps?: number;
  maxWallTimeMs?: number;
  maxTokens?: number;
}

/** POST /api/runs takes no `id` — the server generates the plan id. */
export interface RunPlanRequest {
  name: string;
  steps: RunPlanStep[];
  budgets: RunBudgets;
}

export interface RunStartResponse {
  runId: string;
  jobId: string;
}

/** GET /api/runs/{runId} returns this shape, or `{ error: 'unknown run' }`. */
export interface RunStatusView {
  runId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'parked' | (string & {});
  outputs: Record<string, unknown>;
  reason?: string;
}

export type RunStatusResponse = RunStatusView | { error: string };

export interface AuditEvent {
  event: string;
  runId: string;
  at: string;
  detail: Record<string, unknown>;
}

// GET /api/runs/{runId}/audit and /api/runs/dead-letters/list return bare arrays.

export interface AgentCard {
  id: string;
  name: string;
  version: string;
  capabilities: string[];
  maxBudget: {
    maxSteps: number;
    maxWallTimeMs: number;
  };
}

export interface AgentListResponse {
  agents: AgentCard[];
}

export interface DelegationBudget {
  maxSteps: number;
  maxWallTimeMs: number;
}

export interface DelegationRequest {
  fromAgentId: string;
  toAgentId: string;
  capability: string;
  input: Record<string, unknown>;
  budget: DelegationBudget;
}

export interface DelegationResult {
  ok: boolean;
  data?: unknown;
  reason?: string;
}

export interface ApiError {
  statusCode: number;
  message: string;
}

// ── Fetch wrapper ───────────────────────────────────────────────────────────

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem('relay_token');
}

export function setToken(token: string): void {
  sessionStorage.setItem('relay_token', token);
}

export function clearToken(): void {
  sessionStorage.removeItem('relay_token');
}

export function isAuthenticated(): boolean {
  return getToken() !== null;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401) {
    // Expired/invalid session: drop the token so views bounce to the login
    // prompt (design spec Section 3, AC2).
    clearToken();
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as ApiError;
      if (body.message) message = body.message;
    } catch {
      // ignore parse errors
    }
    throw new ApiRequestError(res.status, message);
  }

  // 204 No Content
  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

// ── Typed API methods ───────────────────────────────────────────────────────

export const api = {
  // Auth
  login: (body: LoginRequest) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),

  logout: () =>
    request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  // Documents / RAG
  upload: (body: UploadRequest) =>
    request<UploadResponse>('/documents', { method: 'POST', body: JSON.stringify(body) }),

  ask: (body: AskRequest) =>
    request<CitedAnswer>('/ask', { method: 'POST', body: JSON.stringify(body) }),

  // Health
  health: () =>
    request<{ status: string; service: string; time: string }>('/health'),

  ragHealth: () =>
    request<{ status: string; chunks: number }>('/health/rag'),

  // Triage
  triageIngest: (body: TriageIngestRequest) =>
    request<TriageIngestResponse>('/triage/items', { method: 'POST', body: JSON.stringify(body) }),

  // Inbox
  inboxList: () =>
    request<InboxItem[]>('/inbox'),

  inboxResolve: (id: string) =>
    request<{ ok: boolean }>(`/inbox/${id}/resolve`, { method: 'POST' }),

  // Approvals
  approvalsList: () =>
    request<ApprovalRequest[]>('/approvals'),

  approvalsPropose: (body: ApprovalProposeRequest) =>
    request<ApprovalRequest>('/approvals', { method: 'POST', body: JSON.stringify(body) }),

  approvalsApprove: (id: string) =>
    request<ApprovalRequest>(`/approvals/${id}/approve`, { method: 'POST' }),

  approvalsReject: (id: string) =>
    request<ApprovalRequest>(`/approvals/${id}/reject`, { method: 'POST' }),

  // Runs
  runsStart: (body: RunPlanRequest) =>
    request<RunStartResponse>('/runs', { method: 'POST', body: JSON.stringify(body) }),

  runsStatus: (runId: string) =>
    request<RunStatusResponse>(`/runs/${runId}`),

  runsAudit: (runId: string) =>
    request<AuditEvent[]>(`/runs/${runId}/audit`),

  runsDeadLetters: () =>
    request<unknown[]>('/runs/dead-letters/list'),

  // A2A
  agentsList: () =>
    request<AgentListResponse>('/agents'),

  delegate: (body: DelegationRequest) =>
    request<DelegationResult>('/delegations', { method: 'POST', body: JSON.stringify(body) }),
};