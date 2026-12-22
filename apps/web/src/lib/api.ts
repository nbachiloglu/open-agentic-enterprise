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

export interface InboxListResponse {
  items: InboxItem[];
}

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

export interface ApprovalListResponse {
  approvals: ApprovalRequest[];
}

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

export interface RunPlanRequest {
  id: string;
  name: string;
  steps: RunPlanStep[];
  budgets: RunBudgets;
}

export interface RunStartResponse {
  runId: string;
  jobId: string;
}

export interface RunStatus {
  runId: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'parked';
  steps: Record<string, unknown>[];
}

export interface AuditEvent {
  event: string;
  runId: string;
  at: string;
  detail: Record<string, unknown>;
}

export interface AuditResponse {
  events: AuditEvent[];
}

export interface DeadLetterResponse {
  entries: Record<string, unknown>[];
}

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
    request<TriageResult>('/triage/items', { method: 'POST', body: JSON.stringify(body) }),

  // Inbox
  inboxList: () =>
    request<InboxListResponse>('/inbox'),

  inboxResolve: (id: string) =>
    request<{ ok: boolean }>(`/inbox/${id}/resolve`, { method: 'POST' }),

  // Approvals
  approvalsList: () =>
    request<ApprovalListResponse>('/approvals'),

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
    request<RunStatus>(`/runs/${runId}`),

  runsAudit: (runId: string) =>
    request<AuditResponse>(`/runs/${runId}/audit`),

  runsDeadLetters: () =>
    request<DeadLetterResponse>('/runs/dead-letters/list'),

  // A2A
  agentsList: () =>
    request<AgentListResponse>('/agents'),

  delegate: (body: DelegationRequest) =>
    request<DelegationResult>('/delegations', { method: 'POST', body: JSON.stringify(body) }),
};