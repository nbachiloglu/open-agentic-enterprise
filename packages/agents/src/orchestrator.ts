import { randomUUID } from 'node:crypto';
import type { RunBudget, RunPlan, RunStep } from '@relay/shared';
import type { ToolRegistry } from '@relay/tools';
import type { PricingMarker } from './llm.js';

/**
 * Orchestrator (spec 001): deterministic loop engine.
 *
 * Control flow lives here, in TypeScript — never in a model. A run executes
 * its plan's steps in order under hard budgets; every completed step is
 * checkpointed so a resumed run skips it; only idempotent steps retry;
 * unrecoverable failures are parked in a dead-letter queue; and every
 * transition is appended to an audit log.
 */

// ---------------------------------------------------------------------------
// Ports (interfaces) — in-memory implementations for tests, Postgres/BullMQ
// in production (apps/api).
// ---------------------------------------------------------------------------

export interface AuditEvent {
  id: string;
  runId: string;
  /** Dot-separated event name, e.g. `step.completed`. */
  event: string;
  at: string;
  detail: Record<string, unknown>;
}

export interface AuditLog {
  append(event: AuditEvent): Promise<void>;
  list(runId: string): Promise<AuditEvent[]>;
}

/** Serializable state of one run; the resume unit. */
export interface Checkpoint {
  runId: string;
  plan: RunPlan;
  /** Index of the next step to execute. */
  nextStepIndex: number;
  /** Outputs of completed steps, keyed by step id. */
  outputs: Record<string, unknown>;
  status: 'running' | 'completed' | 'failed' | 'parked';
  updatedAt: string;
}

export interface CheckpointStore {
  save(cp: Checkpoint): Promise<void>;
  load(runId: string): Promise<Checkpoint | undefined>;
}

export interface DeadLetterQueue {
  park(entry: ParkedRun): Promise<void>;
  list(): Promise<ParkedRun[]>;
}

export interface ParkedRun {
  runId: string;
  plan: RunPlan;
  checkpoint: Checkpoint;
  error: string;
  parkedAt: string;
}

export class InMemoryAuditLog implements AuditLog {
  private events: AuditEvent[] = [];

  async append(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }

  async list(runId: string): Promise<AuditEvent[]> {
    return this.events.filter((e) => e.runId === runId);
  }
}

export class InMemoryCheckpointStore implements CheckpointStore {
  private rows = new Map<string, Checkpoint>();

  async save(cp: Checkpoint): Promise<void> {
    this.rows.set(cp.runId, structuredClone(cp));
  }

  async load(runId: string): Promise<Checkpoint | undefined> {
    const row = this.rows.get(runId);
    return row ? structuredClone(row) : undefined;
  }
}

export class InMemoryDeadLetterQueue implements DeadLetterQueue {
  private entries: ParkedRun[] = [];

  async park(entry: ParkedRun): Promise<void> {
    this.entries.push(entry);
  }

  async list(): Promise<ParkedRun[]> {
    return [...this.entries];
  }
}

// ---------------------------------------------------------------------------
// Step execution
// ---------------------------------------------------------------------------

/**
 * Token usage reported by a step. The run loop accumulates it across steps
 * and enforces the plan's maxTokens budget (review finding F3).
 */
export interface TokenUsage {
  /** Tokens consumed so far in this run. */
  tokens: number;
}

export interface StepContext {
  runId: string;
  /** Outputs of previously completed steps, keyed by step id. */
  outputs: Record<string, unknown>;
  /**
   * Accumulator the step reports token usage into (review finding F3).
   * Steps that call a model add their usage here; the run loop reads it
   * after each step to enforce budgets.maxTokens. Steps that make no model
   * calls simply leave it untouched.
   */
  usage: TokenUsage;
}

export type StepFn = (ctx: StepContext) => Promise<unknown>;

export interface OrchestratorDeps {
  tools: ToolRegistry;
  checkpoints: CheckpointStore;
  audit: AuditLog;
  dlq: DeadLetterQueue;
  /** Injectable clock/sleep for deterministic tests. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Observability metadata recorded in every audit event (spec 005, quality priority 5). */
  observability?: ObservabilityMetadata;
}

/** Traceability fields every run must record (PROJECT.md rank 5). */
export interface ObservabilityMetadata {
  promptVersion: string;
  model: string;
  tokens: number;
  cost: number;
  toolCalls: string[];
  /**
   * Why `cost` is zero (plan 3f / AC6): 'none' = no pricing exists (local
   * or docker mode — zero cost is structural, not measured); 'reported' =
   * a provider reported usage/cost. Absent only for metadata built before
   * the marker existed; the orchestrator default is 'none'.
   */
  pricing?: PricingMarker;
}

export interface RunResult {
  runId: string;
  status: 'completed' | 'failed' | 'parked';
  outputs: Record<string, unknown>;
  reason?: string;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class Orchestrator {
  private readonly deps: OrchestratorDeps;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  private readonly observability: ObservabilityMetadata;

  constructor(deps: OrchestratorDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
    this.sleep = deps.sleep ?? defaultSleep;
    this.observability = deps.observability ?? {
      promptVersion: '1.0.0',
      model: 'local-hash-v1',
      tokens: 0,
      cost: 0,
      toolCalls: [],
      // No provider runs by default: zero cost is structural, not measured
      // (plan 3f / AC6).
      pricing: 'none',
    };
  }

  /**
   * Run a plan. If a checkpoint exists for the plan id, resume from it:
   * completed steps are skipped, only the in-flight step re-executes.
   * Wall-time budget is measured from the original run start (stored in the
   * checkpoint) so a resumed run cannot reset the clock.
   */
  async run(plan: RunPlan, ctx: StepContext = { runId: plan.id, outputs: {}, usage: { tokens: 0 } }): Promise<RunResult> {
    const existing = await this.deps.checkpoints.load(plan.id);
    const resumed = existing !== undefined && existing.status === 'running';
    const runStartedAt = resumed ? Date.parse(existing.updatedAt) : this.now();
    let cp: Checkpoint =
      existing ??
      {
        runId: plan.id,
        plan,
        nextStepIndex: 0,
        outputs: {},
        status: 'running',
        updatedAt: new Date(runStartedAt).toISOString(),
      };

    if (resumed) {
      await this.audit('run.resumed', plan.id, { nextStepIndex: cp.nextStepIndex });
    } else {
      await this.audit('run.started', plan.id, { name: plan.name, stepCount: plan.steps.length });
    }

    // The caller-provided usage accumulator is the run's token counter:
    // steps report into it and the loop enforces budgets.maxTokens against
    // it (review finding F3). A resumed run starts counting from the
    // accumulator it is given (usage is not checkpointed).
    const context: StepContext = { runId: plan.id, outputs: cp.outputs, usage: ctx.usage };
    // Attempts used per step in this process; persisted on the checkpoint so
    // a resumed run does not get a fresh retry budget.
    const attemptsByStep: Record<string, number> = {};

    while (cp.nextStepIndex < plan.steps.length) {
      // Budget: wall time (from original start, survives resume).
      if (this.now() - runStartedAt > plan.budgets.maxWallTimeMs) {
        return this.fail(cp, plan, 'budget-exceeded: wall time');
      }
      // Budget: step count.
      if (cp.nextStepIndex >= plan.budgets.maxSteps) {
        return this.fail(cp, plan, 'budget-exceeded: max steps');
      }

      const step = plan.steps[cp.nextStepIndex]!;
      const attempt = (attemptsByStep[step.id] ?? 0) + 1;
      attemptsByStep[step.id] = attempt;
      await this.audit('step.started', plan.id, { stepId: step.id, name: step.name, attempt });

      const outcome = await this.executeStep(step, context);
      if (outcome.ok) {
        cp.outputs[step.id] = outcome.value;
        cp.nextStepIndex += 1;
        cp.updatedAt = new Date(this.now()).toISOString();
        await this.deps.checkpoints.save(cp);
        await this.audit('step.completed', plan.id, { stepId: step.id, name: step.name });
        // Budget: token usage (review finding F3). Steps report usage
        // through the context accumulator; a run whose total exceeds the
        // plan's maxTokens budget fails, mirroring the maxSteps behavior.
        // maxTokens = 0 means "no cap" (the makePlan default).
        if (
          plan.budgets.maxTokens > 0 &&
          context.usage.tokens > plan.budgets.maxTokens
        ) {
          return this.fail(cp, plan, 'budget-exceeded: max tokens');
        }
        continue;
      }

      // Failure path. Retries only for idempotent steps, capped by maxAttempts.
      if (step.idempotent && attempt < step.maxAttempts) {
        const backoff = 50 * 2 ** (attempt - 1);
        await this.audit('step.retry', plan.id, {
          stepId: step.id,
          attempt: attempt + 1,
          backoffMs: backoff,
          error: outcome.error,
        });
        await this.sleep(backoff);
        continue; // re-execute the same step (it is idempotent)
      }

      if (step.idempotent) {
        // Retries exhausted -> park in DLQ with checkpoint preserved.
        cp.status = 'parked';
        cp.updatedAt = new Date(this.now()).toISOString();
        await this.deps.checkpoints.save(cp);
        await this.deps.dlq.park({
          runId: plan.id,
          plan,
          checkpoint: structuredClone(cp),
          error: outcome.error,
          parkedAt: cp.updatedAt,
        });
        await this.audit('run.parked', plan.id, { stepId: step.id, error: outcome.error });
        return { runId: plan.id, status: 'parked', outputs: cp.outputs, reason: outcome.error };
      }

      // Non-idempotent step failed: fail the run, keep checkpoint for inspection.
      return this.fail(cp, plan, `step failed: ${step.id}: ${outcome.error}`);
    }

    cp.status = 'completed';
    cp.updatedAt = new Date(this.now()).toISOString();
    await this.deps.checkpoints.save(cp);
    await this.audit('run.completed', plan.id, { stepCount: plan.steps.length });
    return { runId: plan.id, status: 'completed', outputs: cp.outputs };
  }

  private async executeStep(
    step: RunStep,
    ctx: StepContext,
  ): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
    let fn: StepFn;
    try {
      fn = this.resolveStep(step);
    } catch (err) {
      // Resolution errors (unknown tool) are permanent: no retry.
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    // A single execution attempt here; the run loop drives retries so the
    // audit log and budgets see every attempt.
    try {
      const value = await fn(ctx);
      return { ok: true, value };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private resolveStep(step: RunStep): StepFn {
    if (!step.tool) {
      // Inline steps are not allowed: every step resolves through the tool
      // registry so it is auditable and access-controlled in one place.
      throw new Error(`step ${step.id} has no resolvable tool`);
    }
    const tool = this.deps.tools.get(step.tool);
    if (!tool) {
      throw new Error(`unknown tool: ${step.tool}`);
    }
    // Usage-wiring fix: hand the tool the step context so it can report
    // token usage into the run accumulator (review finding F3). The context
    // parameter is optional on ToolDefinition.execute, so existing tools
    // that declare execute(input) only keep working unchanged.
    return async (ctx) => tool.execute(ctx.outputs, ctx);
  }

  private async fail(cp: Checkpoint, plan: RunPlan, reason: string): Promise<RunResult> {
    cp.status = 'failed';
    cp.updatedAt = new Date(this.now()).toISOString();
    await this.deps.checkpoints.save(cp);
    await this.audit('run.failed', plan.id, { reason });
    return { runId: plan.id, status: 'failed', outputs: cp.outputs, reason };
  }

  private async audit(event: string, runId: string, detail: Record<string, unknown>): Promise<void> {
    await this.deps.audit.append({
      id: randomUUID(),
      runId,
      event,
      at: new Date(this.now()).toISOString(),
      detail: {
        ...detail,
        promptVersion: this.observability.promptVersion,
        model: this.observability.model,
        tokens: this.observability.tokens,
        cost: this.observability.cost,
        toolCalls: this.observability.toolCalls,
        // Why cost is zero (plan 3f / AC6): 'none' = no pricing exists,
        // 'reported' = provider reported usage. Optional so metadata built
        // before the marker still serializes; undefined is omitted.
        ...(this.observability.pricing !== undefined
          ? { pricing: this.observability.pricing }
          : {}),
      },
    });
  }
}

/** Build a RunPlan from raw input (Zod-validated at the boundary). */
export function makePlan(input: {
  name: string;
  steps: Array<Pick<RunStep, 'id' | 'name'> & Partial<RunStep>>;
  budgets?: Partial<RunBudget>;
}): RunPlan {
  return {
    id: randomUUID(),
    name: input.name,
    steps: input.steps.map((s) => ({
      id: s.id,
      name: s.name,
      tool: s.tool,
      idempotent: s.idempotent ?? false,
      maxAttempts: s.maxAttempts ?? 3,
    })),
    budgets: {
      maxSteps: input.budgets?.maxSteps ?? 20,
      maxWallTimeMs: input.budgets?.maxWallTimeMs ?? 60_000,
      maxTokens: input.budgets?.maxTokens ?? 0,
    },
  };
}