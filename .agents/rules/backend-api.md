# Module: backend and APIs
Standards: OWASP API Security Top 10, RFC 9110/9457, Twelve-Factor App.

## Design decisions
- API style (REST, GraphQL or RPC), versioning and pagination are recorded in an ADR
  with the alternatives considered, not chosen silently.
- A breaking change needs all three: a new version, a deprecation period with an
  announced sunset date, and a migration guide.

## Contract and input
- Contract first: update the OpenAPI/schema before the handler; generate types or clients
  from it if the project does. Keep every endpoint, including deprecated ones, in it.
- Validate each request against a schema at the boundary (zod, pydantic, ...): reject
  unknown fields (mass assignment) and cap body size.
- Responses use explicit schemas: return only fields the caller may see, never whole
  database objects.

## Access control
- Authentication on by default; mark public endpoints (health, login, webhooks) explicitly.
- Authorize per object, per field and per function: the caller may access *this* record,
  *this* property, and admin-only operations (prevents BOLA, BOPLA, BFLA).

## Behavior
- One error format (RFC 9457 problem+json or the project's) and correct status codes.
- PUT and DELETE are idempotent; POST that creates orders, payments or messages takes an
  idempotency key.
- Paginate every list with a capped page size. Rate-limit public endpoints.
- Outbound calls: timeouts and backoff. URLs that come from users pass an allowlist (SSRF).
  Validate third-party API responses like user input.
- CORS: explicit origin allowlist; never `*` with credentials.
- No N+1 queries; list endpoint tests assert the query count when practical.

## Operations
- Config from the environment; fail at startup if required config is missing.
- On SIGTERM, stop accepting requests, finish in-flight ones, close pools.
- Separate liveness (process alive) and readiness (dependencies reachable) endpoints.
- Structured JSON logs with a request ID; latency and error-rate metrics; OpenTelemetry
  traces if used. No personal data or secrets in logs.
- Never remove or rename a field in a released API: add, deprecate, then remove in a new
  version.
- Integration tests run against a real database (e.g. Testcontainers), not mocks of it.
