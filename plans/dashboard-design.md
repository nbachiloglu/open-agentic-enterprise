# Relay Dashboard — Design Spec (Roadmap Step 1)

**Status:** design-only; no code changed by this document.
**Scope:** build out `apps/web` from a single-form page into a small multi-view
dashboard that exercises the whole API surface (18 endpoints), per roadmap
Step 1 (commits 1a–1h). **Out of scope:** new dependencies, CSS frameworks,
component libraries, rewrites of working pages, deployment, multi-user auth
beyond the demo session store.

**Design principle:** the existing pages are the starting point. Each view
already exists as a skeleton; this spec defines what each view must show,
which endpoints it consumes, and its loading/empty/error behavior. The
visual system (Section 4) is extracted from the current code and stays.

---

## 1. Overview + scope

Roadmap Step 1 turns the web app into a reviewer-clickable tour of the system:
RAG (Ask), triage (Inbox), approvals, orchestrator runs (audit + dead letters)
and A2A delegation. The API already exposes everything; the gap is frontend
coverage and session UX.

Tie to roadmap commits:

| Commit | Deliverable in this spec |
|--------|--------------------------|
| 1a | `apps/web/src/lib/api.ts` — already complete (Section 3). Verify against controllers; add only what is missing. |
| 1b | Auth shell: login form with password field, `sessionStorage` token, logout, redirect-to-login guard (Section 2.1). |
| 1c | Ask + upload view (Section 2.3). |
| 1d | Inbox view (Section 2.4). |
| 1e | Approvals view (Section 2.5). |
| 1f | Runs view + audit + dead letters (Section 2.6). |
| 1g | Agents + delegation view (Section 2.7). |
| 1h | Nav shell + README screenshot section (Section 2.2, Section 4). |

Acceptance criteria this design covers (roadmap Step 1):

- **AC1** — Given a logged-in session, when I visit each view, then the
  corresponding API data renders (empty state included) and actions
  round-trip successfully. → Every page spec below lists endpoints, shapes
  and interaction states.
- **AC2** — Given no token, when I open any view, then I am shown the login
  form. → Section 2.1 (auth guard) + per-page guard behavior.
- **AC3** — `pnpm typecheck`, `pnpm test` green; `next build` succeeds. →
  Section 3 (typed client, no `any`), Section 4 (no new deps, inline styles).

---

## 2. Per-page spec

All pages are `'use client'` Next.js App Router pages. All consume the typed
client in `apps/web/src/lib/api.ts` (Section 3). All pages share the auth
guard pattern (Section 2.1) and the visual tokens (Section 4).

### 2.1 Auth shell — `apps/web/src/app/page.tsx` (home/login)

**Layout**

```
┌────────────────────────────────────────────┐
│ nav (layout.tsx): Relay | Ask Inbox …      │
├────────────────────────────────────────────┤
│  main (maxWidth 720, margin auto, pad 24)  │
│                                            │
│  [signed out]                              │
│   h1 "Relay"                               │
│   p  "Spec-driven agentic back-office      │
│       copilot — sign in to continue."      │
│   card: h2 "Sign in"                       │
│         Email    [admin@relay.dev]         │
│         Password [••••••]   (type=password)│
│         [Login]                            │
│         error text (red) if failed         │
│                                            │
│  [signed in]                               │
│   h1 "Relay"                               │
│   p  "Signed in as {email} ({role})."      │
│   card: quick links to the five views      │
│         [Log out]                          │
└────────────────────────────────────────────┘
```

**Data shown**

- Signed-out: nothing from the API until login.
- Signed-in: the session's `email` and `role` (from `LoginResponse`, kept in
  component state; optionally mirrored to `sessionStorage` as
  `relay_role`/`relay_email` so the guard can show them without a round trip).

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| Login | `POST /api/auth/login` | `{ email: string; password: string }` | `201 { token: string; role: 'admin'\|'approver'\|'member' }` / `401 { statusCode, message }` |
| Logout | `POST /api/auth/logout` | — | `201 { ok: true }` |

Note (from `auth.module.ts`): Phase 1 dev auth accepts any non-empty password;
emails starting with `admin@` get the `admin` role, everyone else `member`.
The login form must NOT hardcode a password value — an empty `password`
field with `required` is correct (the current page already does this).

**Interaction states**

- Loading (checking session): `Loading…` in the main container.
- Empty: n/a (form page).
- Error: 401 → red text under the form: the API `message` ("invalid
  credentials") or fallback "Login failed". Network error → same red text.

**Auth guard (shared by every other page).** Each page checks
`isAuthenticated()` on mount:

- token present → render the page, fetch data.
- token absent → render the "Please log in first" card with a link to `/`
  (current behavior; keep it — a redirect loop through middleware is not
  worth it for a demo; the link satisfies AC2 "shown the login form").
- API returns 401 on a data call (expired/invalid token) → clear the token
  and show the login prompt. This is the one behavior the current pages
  lack; add it in the `request()` wrapper (Section 3).

### 2.2 Nav shell — `apps/web/src/app/layout.tsx`

**Layout** (keep current; minor additions only)

```
┌──────────────────────────────────────────────────────────┐
│ Relay | Ask  Inbox  Approvals  Runs  Agents    [role/logout] │
└──────────────────────────────────────────────────────────┘
```

**Changes**

- Replace the "Login" nav link with the auth state: when signed in show the
  role + a "Log out" action; when signed out show "Login" (→ `/`).
  Implementation: a small client component (`AuthNav`) inside the nav, since
  `layout.tsx` is a server component and `sessionStorage` is client-only.
- Active-link highlight: bold/underline the link matching the current path
  (client component with `usePathname`).
- No other structural change: the nav is a flex row, white background,
  `1px solid #e2e8f0` bottom border — keep.

### 2.3 Ask / RAG view — `apps/web/src/app/ask/page.tsx`

**Layout** (keep current two-card layout)

```
main (720)
  h1 "Ask / RAG"
  p  "Index a document and ask questions over the corpus.
      Answers cite sources or abstain."
  card 1: h2 "Index a document"
          Title [input]  Text [textarea rows=5]  [Upload]
          success line (green) after upload
  card 2: h2 "Ask a question"
          [question input flex:1] [Ask]
          answer paragraph (fontWeight 500)
          citations: blockquote per citation
            (borderLeft 3px #94a3b8, paddingLeft 12)
            **documentTitle**: excerpt
          abstention line (italic, #64748b) when citations empty
  error line (red) at bottom
```

**Data shown**: upload result (`documentId`, `chunkCount`), cited answer
(`answer`, `citations[]` with `chunkId`, `documentTitle`, `excerpt`).

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| Upload | `POST /api/documents` | `{ title: string (1–200); text: string (≥1) }` | `201 { documentId: string; chunkCount: number }` |
| Ask | `POST /api/ask` | `{ question: string (3–2000); topK?: 1–20 }` | `201 { answer: string; citations: Citation[] }` |

Note (from `documents.module.ts`): when the embedding server is unreachable
the API returns `503 { message: 'AI service unavailable' }` — the error line
must surface this message (it does, via `ApiRequestError.message`). Invalid
bodies return `200 { answer: 'Invalid question.', citations: [] }` for ask
and `{ documentId: '', chunkCount: 0 }` for upload — treat empty
`documentId` as a client-side validation failure message.

**Interaction states**

- Loading: buttons disabled with "Uploading…"/"Asking…" (current behavior).
- Empty: before any ask — no answer block. Abstention state: answer shown,
  citations empty → italic "No matching sources found — the system abstained
  rather than fabricate." (keep current copy).
- Error: red text with API message (e.g. 503 "AI service unavailable").

### 2.4 Inbox view — `apps/web/src/app/inbox/page.tsx`

**Layout** (keep current)

```
main (720)
  h1 "Inbox"
  p  "Items awaiting human review from the triage agent."
  [Loading…]                      while loading
  [error red]                     on failure
  "No open items — inbox is clear."   empty state (#64748b)
  per item — card:
    [category badge]  confidence: NN%        [Resolve]
    item text
    Created: <locale string>   (12px #94a3b8)
```

**Data shown**: open inbox items — `id`, `itemId`, `category`, `confidence`,
`text`, `status`, `createdAt`.

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| List | `GET /api/inbox` | — | `200 InboxItem[]` (controller returns a bare array; the client's `InboxListResponse` wrapper `{ items }` is WRONG — see Section 3) |
| Resolve | `POST /api/inbox/{id}/resolve` | — | `201 { ok: true }` / `404 { statusCode, message: 'inbox item not found' }` |

Roles: admin/approver only (`@RequireRoles('admin', 'approver')`). A member
session gets 403 — the error line shows the API message ("insufficient role").

**Optional addition (roadmap check 1d):** a small "Send to triage" form on
this page (`POST /api/triage/items` with `{ source, text }` →
`TriageResult & { inboxId? }`) so a reviewer can create an inbox item and
resolve it without curl. Low cost, high demo value; include it.

**Interaction states**

- Loading: `Loading…` paragraph; Resolve button per item disabled with
  "Resolving…" while its request is in flight.
- Empty: "No open items — inbox is clear."
- Error: red text; 404 on resolve → re-fetch the list (item already gone).

### 2.5 Approvals view — `apps/web/src/app/approvals/page.tsx`

**Layout** (keep current)

```
main (720)
  h1 "Approvals"
  p  "Side-effecting actions that require human approval before execution."
  card: h2 "Propose an action"
        Item ID (UUID) [input]
        Tool name      [input]
        Input (JSON)   [textarea monospace]
        [Propose]
  h2 "Pending approvals"
  [Loading…] / [error red] / "No approvals to review." (empty)
  per approval — card:
    [status badge]  toolName                  [Approve] [Reject]  (pending only)
    Item: <code>itemId</code>
    <pre> input JSON </pre>
    Created … · Decided by … · Executed …   (12px #94a3b8)
```

**Data shown**: pending approvals — `id`, `itemId`, `toolName`, `input`,
`status`, `createdAt`, `decidedBy`, `decidedAt`, `executedAt`.

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| Propose | `POST /api/approvals` | `{ itemId: uuid; toolName: string (1–100); input: object }` | `201 ApprovalRequest` / `400` (invalid body or unknown tool — the service throws `ActionExecutionError` for unknown tools; surface its message) |
| List | `GET /api/approvals` | — | `200 ApprovalRequest[]` (bare array; client wrapper wrong — Section 3) |
| Approve | `POST /api/approvals/{id}/approve` | — | `201 ApprovalRequest` / `403`/`409` "approval already decided" |
| Reject | `POST /api/approvals/{id}/reject` | — | `201 ApprovalRequest` / `403`/`409` |

Roles: propose = admin/member; list/approve/reject = admin/approver.

**Interaction states**

- Loading: `Loading…`; action buttons disabled with the id tracked in
  `actionLoading` (current behavior).
- Empty: "No approvals to review."
- Error: red text; after approve/reject the list is re-fetched (current
  behavior — correct, because the controller returns only pending rows, so a
  decided approval disappears; the "executed state visible" AC is met by the
  re-fetch showing it gone plus the audit trail on the Runs view).
- JSON parse error in the propose form: "Input must be valid JSON" (keep).

### 2.6 Runs view — `apps/web/src/app/runs/page.tsx`

**Layout** (keep current; fix the status shape — Section 3)

```
main (720)
  h1 "Runs"
  p  "Start orchestrator runs, monitor status, view audit trails,
      and inspect dead letters."
  card: h2 "Start a run"
        [run name input flex:1] [Start]
  card (after start): h2 "Run: {runId}"
        Status: [colored badge]
        Steps: <pre> JSON </pre>        (when steps/outputs non-empty)
  card (when events): h2 "Audit trail"
        per event: **event**  timestamp
                   <pre> detail JSON </pre>
  card: h2 "Dead letters"
        [Load dead letters]
        "No dead letters." / <pre> JSON </pre>
  [error red]
```

**Data shown**: run status (`runId`, `status`, `outputs`, optional `reason`),
audit events (`event`, `runId`, `at`, `detail`), dead-letter entries.

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| Start | `POST /api/runs` | `{ name: string (1–200); steps: [{ id, name, tool, idempotent?, maxAttempts? }] (1–20); budgets?: { maxSteps?, maxWallTimeMs?, maxTokens? } }` — NOTE: no `id` field; the server generates the plan id | `201 { runId: string; jobId: string }` / `400 { error: 'invalid run request' }` |
| Status | `GET /api/runs/{runId}` | — | `200 { runId, status: 'pending'\|'running'\|'completed'\|'failed'\|'parked', outputs: object, reason?: string }` / `200 { error: 'unknown run' }` (controller returns 200 with an error body, not 404) |
| Audit | `GET /api/runs/{runId}/audit` | — | `200 AuditEvent[]` (bare array; client wrapper wrong — Section 3) |
| Dead letters | `GET /api/runs/dead-letters/list` | — | `200 unknown[]` (bare array; client wrapper wrong — Section 3) |

Roles: start = admin/member; status = all; audit + dead letters = admin/approver.

**Polling**: keep the current 2s `setInterval` poll of status + audit, stopped
on terminal status (`completed`/`failed`/`parked`) and on unmount. Treat
`{ error: 'unknown run' }` as "not checkpointed yet" — keep polling a couple
of times before surfacing an error (a run just queued may not have a
checkpoint yet).

**Interaction states**

- Loading: "Starting…" on the button; status badge updates while polling.
- Empty: no run card until a run is started; "No dead letters." when the list
  is empty; audit card hidden when there are no events.
- Error: red text; polling errors currently stop polling silently — surface
  the message instead (fail loudly per project rules).

### 2.7 Agents + delegation view — `apps/web/src/app/agents/page.tsx`

**Layout** (keep current)

```
main (720)
  h1 "Agents"
  p  "Registered agent cards and A2A delegation."
  h2 "Agent cards"
  [Loading…] / [error red] / "No agents registered." (empty)
  per card: h3 name
            v{version} · ID: <code>
            Capabilities: [chip][chip]
            Budget: max N steps, Nms
  card: h2 "Delegate work"
        From agent ID / To agent ID / Capability / Input (JSON)
        Max steps / Max wall time (ms)
        [Delegate]
        Result: OK|Failed (+ reason, + data <pre>)
```

**Data shown**: agent cards (`id`, `name`, `version`, `capabilities[]`,
`maxBudget`), delegation result (`ok`, `data?`, `reason?`).

**Endpoints**

| Action | Endpoint | Request | Response |
|--------|----------|---------|----------|
| List | `GET /api/agents` | — | `200 { agents: AgentCard[] }` (wrapped — client is correct here) |
| Delegate | `POST /api/delegations` | `{ fromAgentId: uuid; toAgentId: uuid; capability: string; input: object; budget: { maxSteps: 1–100; maxWallTimeMs: 1–600000 } }` | `201 { ok: boolean; data?: unknown; reason?: string }` (200-level even on refusal — render the refusal, do not throw) |

Roles: all authenticated roles.

**Interaction states**

- Loading: `Loading…`; "Delegating…" on the button.
- Empty: "No agents registered."
- Error: red text for request failures; a `ok: false` result renders inline
  with the `reason` (current behavior — correct).

**Usability note**: the delegation form requires raw agent UUIDs. Pre-fill
`toAgentId` from the first listed card's id (the seeded Triage Agent,
`33333333-3333-4333-8333-333333333333`) and offer a "use this card" click on
each card that fills both id fields. This makes the roadmap check "delegate a
triage task, see result" clickable without copying UUIDs.

---

## 3. API client additions — `apps/web/src/lib/api.ts`

The client is already complete and typed (commit 1a is effectively done).
Verified against the controllers, the following **corrections** are needed —
each is a small, typecheck-checked change:

1. **Response-shape mismatches** (controllers return bare arrays; the client
   declares wrappers). Fix the client types to match the API, not the
   openapi.json wish:
   - `inboxList()` → `InboxItem[]` (controller: `Promise<InboxItem[]>`).
   - `approvalsList()` → `ApprovalRequest[]` (controller: bare array).
   - `runsAudit()` → `AuditEvent[]` (controller: bare array).
   - `runsDeadLetters()` → `unknown[]` (controller: bare array).
   - `runsStatus()` → `RunStatusView { runId; status: string; outputs:
     Record<string, unknown>; reason?: string }` — the current `RunStatus`
     type has `steps: Record<string, unknown>[]` which the API never returns.
   - `runsStart()` request type: drop `id` (the server generates the plan
     id; sending one is ignored). Keep `RunStartResponse { runId; jobId }`.
2. **401 handling in `request()`**: on `res.status === 401`, call
   `clearToken()` before throwing, so expired sessions bounce to the login
   prompt (AC2).
3. **`triageIngest` return type**: `TriageResult & { inboxId?: string } |
   { error: string }` — the controller can return `{ error: 'invalid triage
   item' }` with a 201. The inbox page's new triage form must handle both.
4. No new endpoints are needed: every endpoint the dashboard uses already
   has a typed method. `health()`/`ragHealth()` exist and can back an
   optional status line on the home view (not required by ACs).

New types to add/adjust (exact names): `RunStatusView`, fix `InboxListResponse`
→ remove or retype, `TriageIngestResponse`. All other types match the
controllers as-is.

---

## 4. Visual system (extracted from existing code)

No new dependencies, no CSS files, no frameworks — inline `React.CSSProperties`
objects, matching the current convention. Tokens below are the ones already
in use; reuse them, do not invent new ones.

**Color tokens**

| Token | Value | Used for |
|-------|-------|----------|
| page background | `#f8fafc` | `body` background |
| surface | `white` | nav, cards, code blocks |
| border | `#e2e8f0` (slate-200) | card borders, nav border, dividers |
| text primary | default (near-black) | headings, body |
| text secondary | `#475569` (slate-600) | meta lines |
| text muted | `#64748b` (slate-500) | empty states, timestamps |
| text faint | `#94a3b8` (slate-400) | created dates, budget lines |
| link/nav | `#334155` (slate-700) | nav links |
| error | `red` / `#dc2626` | error text |
| success | `green` | upload success, delegation OK |
| info chip | bg `#e0f2fe`, text `#0369a1` | category + capability badges |
| status pending | bg `#fef3c7`, text `#92400e` | approval badge |
| status approved | bg `#d1fae5`, text `#065f46` | approval badge |
| status rejected | bg `#fee2e2`, text `#991b1b` | approval badge |
| status expired | bg `#e2e8f0`, text `#475569` | approval badge |
| run status | `#f59e0b` pending, `#3b82f6` running, `#10b981` completed, `#ef4444` failed, `#6b7280` parked | run badge (white text) |

**Spacing**: page container `maxWidth: 720, margin: '0 auto', padding: 24`;
card `padding: 16, marginBottom: 16`; form field `marginBottom: 8–12`;
nav `padding: '12px 24px', gap: 16`.

**Typography**: `fontFamily: 'system-ui, sans-serif'` (body); headings
default h1/h2/h3; meta text `fontSize: 12–13`; badges `fontSize: 11–12,
fontWeight: 600, padding: '2px 8px', borderRadius: 4`; code/JSON
`fontFamily: 'monospace', fontSize: 11–12, background: '#f8fafc', padding:
8, borderRadius: 4, overflow: 'auto'`.

**Component patterns** (all already exist — reuse):

- `card`: white, `1px solid #e2e8f0`, `borderRadius: 8`, `padding: 16`,
  `marginBottom: 16`.
- Badge: inline-block pill with bg/color from the status map above.
- Blockquote citation: `borderLeft: '3px solid #94a3b8', margin: '8px 0',
  paddingLeft: 12`.
- Form field: label `display: 'block', marginBottom: 4`; input/textarea
  `width: '100%', boxSizing: 'border-box'`; buttons disabled + text swap
  ("…ing…") while in flight.
- Page state trio: `Loading…` paragraph, red error paragraph, muted empty
  paragraph — every list view uses all three.

---

## 5. Out of scope / explicitly deferred

- New dependencies, CSS frameworks, component libraries, Tailwind/shadcn
  (PROJECT.md stack constraint; roadmap gate).
- Rewrites of working pages; this spec builds out, not replaces.
- Real auth (password hashing, user store) — Phase 1 dev login stays.
- Role-based UI hiding beyond surfacing API 403s (the demo session store has
  one role per login; full RBAC UI is later).
- WebSocket/real-time updates — polling (runs) and manual refresh are enough.
- Deployment, hosting, multi-user concerns (roadmap out-of-scope).
- Inbox item detail pages, approval history beyond pending, run plan editing,
  dead-letter replay UI — none required by Step 1 ACs.
- README screenshot section content (commit 1h) is a documentation task, not
  a design decision; it just needs the views above to exist.