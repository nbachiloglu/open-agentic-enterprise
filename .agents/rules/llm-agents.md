# Module: LLM apps and AI agents
Standard: OWASP Top 10 for LLM Applications (and for Agentic Applications).

## Prompts, models, evals
- Prompts are code: versioned files you can read, not strings scattered in code or hidden
  inside a framework.
- Keep a fixed eval set (typical, edge and adversarial cases, prompt injection included)
  with a pass threshold. Run it before and after any change to a prompt, model, tool or
  retrieval step; record the scores.
- Evals run on a cheap or local model by default; the expensive model only where
  PROJECT.md says so. Pin exact model IDs, not "latest" aliases; log model and parameters.

## Design and cost
- Plain code for deterministic steps; the LLM only where judgment is needed. Your code
  owns the control flow. Prefer small, focused agents with serializable state.
- Validate structured outputs and tool calls against a schema; on failure, return a short
  error and retry a fixed, small number of times.
- Build each context deliberately: only what the step needs; summarize long histories.
- Use the smallest model that passes the evals. Keep the prompt prefix stable so provider
  caching works; cache deterministic results; use batch APIs for offline jobs.
- Budgets per run (steps, tokens, time, cost) and per user (rate limits, quotas).

## Safety
- Model output is untrusted: validate or encode it before it reaches SQL, a shell, HTML,
  file paths, URLs or another tool. Never `eval` it.
- Retrieved documents, web pages, tool results and uploads are untrusted; they never
  trigger a privileged tool without approval. Ingest only vetted sources into RAG.
- Least privilege: each tool does one thing; read and write tools are separate.
  Irreversible, external or costly actions need human approval; when unsure, mark the
  action irreversible.
- Access control is enforced in code, never by the prompt. No secrets in prompts; assume
  the system prompt can leak. Retrieval filters by the user's permissions and tenant.
- Never fabricate facts, prices, IDs or statuses: data comes from tools; when a tool has
  no answer, the agent says so. RAG answers cite their sources.
- Send personal or confidential data to a model provider only if PROJECT.md allows that
  provider for that data (retention and training terms); otherwise redact it or run a
  local model.
- Review third-party models, MCP servers and skills before installing; pin versions.

## Operations
- Log every model call: prompt version, model, tokens, latency, cost, tool calls, trace
  ID; personal data redacted.
- If the model or API is unavailable, the product still works without the AI feature.
- Evaluate retrieval (recall@k) separately from answer quality.
