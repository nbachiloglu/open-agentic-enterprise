import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ToolRegistry, type ToolDefinition } from '@relay/tools';
import {
  InMemoryAuditLog,
  InMemoryCheckpointStore,
  InMemoryDeadLetterQueue,
  Orchestrator,
  makePlan,
  type StepContext,
  type TokenUsage,
} from './orchestrator.js';

// ---------------------------------------------------------------------------
// Test harness: deterministic clock/sleep, in-memory ports.
// ---------------------------------------------------------------------------

function makeTool(
  name: string,
  execute: (input: unknown) => Promise<unknown>,
  effect: ToolDefinition['effect'] = 'read',
): ToolDefinition {
  return {
    name,
    description: `test tool ${name}`,
    inputSchema: z.unknown(),
    effect,
    execute,
  };
}

function harness() {
  const tools = new ToolRegistry();
  const checkpoints = new InMemoryCheckpointStore();
  const audit = new InMemoryAuditLog();
  const dlq = new InMemoryDeadLetterQueue();
  let clock = 0;
  const sleeps: number[] = [];
  const orchestrator = new Orchestrator({
    tools,
    checkpoints,
    audit,
    dlq,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms; // wall time advances with sleeps (budget tests)
    },
  });
  return { tools, checkpoints, audit, dlq, orchestrator, sleeps, advance: (ms: number) => (clock += ms) };
}

// ---------------------------------------------------------------------------
// Spec 001 acceptance criteria.
// ---------------------------------------------------------------------------

describe('orchestrator: happy path', () => {
  it('runs steps in order and records outputs + audit trail', async () => {
    const h = harness();
    h.tools.register(makeTool('one', async () => 'first'));
    h.tools.register(makeTool('two', async () => 'second'));

    const plan = makePlan({
      name: 'two-step',
      steps: [
        { id: 's1', name: 'first', tool: 'one' },
        { id: 's2', name: 'second', tool: 'two' },
      ],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');
    expect(result.outputs['s1']).toBe('first');
    expect(result.outputs['s2']).toBe('second');

    const events = await h.audit.list(plan.id);
    const names = events.map((e) => e.event);
    expect(names).toEqual([
      'run.started',
      'step.started',
      'step.completed',
      'step.started',
      'step.completed',
      'run.completed',
    ]);
  });
});

describe('orchestrator: observability traceability (spec 005, quality priority 5)', () => {
  it('records prompt version, model, tokens, cost and tool calls in audit events', async () => {
    const h = harness();
    h.tools.register(makeTool('one', async () => 'first'));
    h.tools.register(makeTool('two', async () => 'second'));

    const plan = makePlan({
      name: 'two-step',
      steps: [
        { id: 's1', name: 'first', tool: 'one' },
        { id: 's2', name: 'second', tool: 'two' },
      ],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');

    const events = await h.audit.list(plan.id);
    const started = events.find((e) => e.event === 'run.started');
    expect(started).toBeDefined();
    expect(started!.detail['promptVersion']).toBeDefined();
    expect(started!.detail['model']).toBeDefined();
    expect(started!.detail['tokens']).toBeDefined();
    expect(started!.detail['cost']).toBeDefined();
    expect(started!.detail['toolCalls']).toBeDefined();

    const completed = events.find((e) => e.event === 'run.completed');
    expect(completed).toBeDefined();
    expect(completed!.detail['promptVersion']).toBeDefined();
    expect(completed!.detail['model']).toBeDefined();
    expect(completed!.detail['tokens']).toBeDefined();
    expect(completed!.detail['cost']).toBeDefined();
    expect(completed!.detail['toolCalls']).toBeDefined();
  });

  it('marks pricing as "none" by default: zero cost is structural, not measured', async () => {
    // Plan 3f / AC6: with no provider configured the audit trail must say
    // WHY cost is zero — 'none' (no pricing exists), not a measured 0.
    const h = harness();
    h.tools.register(makeTool('one', async () => 'first'));

    const plan = makePlan({ name: 'one-step', steps: [{ id: 's1', name: 'first', tool: 'one' }] });
    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');
    const events = await h.audit.list(plan.id);
    const started = events.find((e) => e.event === 'run.started');
    const completed = events.find((e) => e.event === 'run.completed');
    expect(started!.detail['pricing']).toBe('none');
    expect(completed!.detail['pricing']).toBe('none');
  });

  it('carries the pricing marker given in observability metadata', async () => {
    // When a run is wired with provider-reported usage, the marker passes
    // through into the audit detail as 'reported' (plan 3f / AC6).
    const h = harness();
    const reported = new Orchestrator({
      tools: h.tools,
      checkpoints: h.checkpoints,
      audit: h.audit,
      dlq: h.dlq,
      now: () => 0,
      observability: {
        promptVersion: '1.0.0',
        model: 'test-model',
        tokens: 42,
        cost: 0.01,
        toolCalls: [],
        pricing: 'reported',
      },
    });
    h.tools.register(makeTool('one', async () => 'first'));

    const plan = makePlan({ name: 'one-step', steps: [{ id: 's1', name: 'first', tool: 'one' }] });
    const result = await reported.run(plan);

    expect(result.status).toBe('completed');
    const events = await h.audit.list(plan.id);
    const started = events.find((e) => e.event === 'run.started');
    expect(started!.detail['pricing']).toBe('reported');
  });
});

describe('orchestrator: retries (AC 1)', () => {
  it('retries an idempotent step that fails transiently, then completes', async () => {
    const h = harness();
    let calls = 0;
    h.tools.register(
      makeTool(
        'flaky',
        async () => {
          calls += 1;
          if (calls < 3) throw new Error('transient failure');
          return 'recovered';
        },
        'write',
      ),
    );

    const plan = makePlan({
      name: 'retry-me',
      steps: [{ id: 's1', name: 'flaky step', tool: 'flaky', idempotent: true, maxAttempts: 3 }],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');
    expect(result.outputs['s1']).toBe('recovered');
    expect(calls).toBe(3);

    const events = await h.audit.list(plan.id);
    const retries = events.filter((e) => e.event === 'step.retry');
    expect(retries).toHaveLength(2);
    // Exponential backoff: 50ms then 100ms.
    expect(h.sleeps).toEqual([50, 100]);
  });

  it('never retries a non-idempotent step', async () => {
    const h = harness();
    let calls = 0;
    h.tools.register(
      makeTool(
        'dangerous',
        async () => {
          calls += 1;
          throw new Error('boom');
        },
        'irreversible',
      ),
    );

    const plan = makePlan({
      name: 'no-retry',
      steps: [{ id: 's1', name: 'dangerous', tool: 'dangerous', idempotent: false }],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('failed');
    expect(result.reason).toContain('step failed');
    expect(calls).toBe(1);
  });
});

describe('orchestrator: checkpoint resume (AC 2)', () => {
  it('resumes from checkpoint without re-executing completed steps', async () => {
    const h = harness();
    const executed: string[] = [];
    // Step 1 succeeds and is checkpointed; step 2 (a different tool) throws:
    // non-idempotent -> run fails, checkpoint kept at nextStepIndex = 1.
    h.tools.register(makeTool('first', async () => 'done-first', 'write'));
    h.tools.register(
      makeTool(
        'second',
        async () => {
          throw new Error('simulated crash mid-run');
        },
        'write',
      ),
    );

    const plan = makePlan({
      name: 'resume-me',
      steps: [
        { id: 's1', name: 'step one', tool: 'first', idempotent: false },
        { id: 's2', name: 'step two', tool: 'second', idempotent: false },
      ],
    });

    const first = await h.orchestrator.run(plan);
    expect(first.status).toBe('failed');
    expect(executed).toEqual([]); // tools do not record; checkpoint proves s1 ran

    // Fresh orchestrator over the same checkpoint store (process restart).
    // The 'second' tool now succeeds; 'first' must NOT run again.
    const h2 = harness();
    let secondCalls = 0;
    h2.tools.register(
      makeTool(
        'first',
        async () => {
          executed.push('first-reran');
          return 'done-first';
        },
        'write',
      ),
    );
    h2.tools.register(
      makeTool(
        'second',
        async () => {
          secondCalls += 1;
          return 'done-second';
        },
        'write',
      ),
    );
    const cp = await h.checkpoints.load(plan.id);
    expect(cp).toBeDefined();
    expect(cp!.nextStepIndex).toBe(1); // step 1 completed, step 2 pending
    await h2.checkpoints.save({ ...cp!, status: 'running' });

    const resumed = await h2.orchestrator.run(plan);
    expect(resumed.status).toBe('completed');
    // Step 1 was checkpointed completed -> never re-executed; only step 2 ran.
    expect(executed).toEqual([]);
    expect(secondCalls).toBe(1);
    expect(resumed.outputs['s1']).toBe('done-first');

    const events = await h2.audit.list(plan.id);
    expect(events.map((e) => e.event)).toContain('run.resumed');
    // The resumed run did not re-audit step s1 as started.
    const s1Starts = events.filter(
      (e) => e.event === 'step.started' && e.detail['stepId'] === 's1',
    );
    expect(s1Starts).toHaveLength(0);
  });
});

describe('orchestrator: budgets (AC 3)', () => {
  it('stops a run that exceeds the maxTokens budget', async () => {
    // Review finding F3: makePlan records a maxTokens budget, but the run
    // loop never enforced it. Steps report token usage through the run
    // context's usage accumulator; once the run total exceeds the budget
    // the run fails, mirroring the maxSteps/maxWallTime exceedance behavior.
    const h = harness();

    const plan = makePlan({
      name: 'budget-tokens',
      steps: Array.from({ length: 4 }, (_, i) => ({
        id: `s${i}`,
        name: `step ${i}`,
        tool: 'burn',
      })),
      budgets: { maxTokens: 100 },
    });

    // Each step burns 40 tokens, reported through the step context's usage
    // accumulator. After 3 steps the total (120) exceeds the 100 budget,
    // so the run must fail.
    const usage: TokenUsage = { tokens: 0 };
    h.tools.register(
      makeTool('burn', async () => {
        usage.tokens += 40;
        return 'ok';
      }),
    );

    const result = await h.orchestrator.run(plan, {
      runId: plan.id,
      outputs: {},
      usage,
    });

    // Without enforcement the run completes; with it, it must fail.
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('budget-exceeded');
    expect(result.reason).toContain('tokens');
    const events = await h.audit.list(plan.id);
    expect(events.map((e) => e.event)).toContain('run.failed');
  });

  it('completes a run that stays under the maxTokens budget (regression guard)', async () => {
    const h = harness();
    h.tools.register(makeTool('talk', async () => 'ok'));

    const plan = makePlan({
      name: 'under-tokens',
      steps: Array.from({ length: 3 }, (_, i) => ({
        id: `s${i}`,
        name: `step ${i}`,
        tool: 'talk',
      })),
      budgets: { maxTokens: 1000 },
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');
  });

  it('trips the maxTokens budget through real tool wiring (execute receives the step context)', async () => {
    // Usage-wiring fix: the budget test above reports into a hand-made
    // accumulator passed to run(); this test proves the REAL wiring — a
    // registered tool receiving the step context via tool.execute — feeds the
    // same accumulator, so a live run's budget can trip.
    const h = harness();
    let receivedContext = false;
    h.tools.register(
      makeTool(
        'burn',
        // Second parameter: the step context the orchestrator hands to tools.
        async (_input: unknown, ctx?: StepContext) => {
          if (ctx !== undefined) {
            receivedContext = true;
            ctx.usage.tokens += 40;
          }
          return 'ok';
        },
      ),
    );

    const plan = makePlan({
      name: 'budget-wired',
      steps: Array.from({ length: 4 }, (_, i) => ({
        id: `s${i}`,
        name: `step ${i}`,
        tool: 'burn',
      })),
      budgets: { maxTokens: 100 },
    });

    const result = await h.orchestrator.run(plan);

    // The tool must have been handed the step context...
    expect(receivedContext).toBe(true);
    // ...and its reported usage must trip the budget (4 steps x 40 > 100).
    expect(result.status).toBe('failed');
    expect(result.reason).toContain('budget-exceeded');
    expect(result.reason).toContain('tokens');
  });

  it('keeps single-parameter tools compatible: execute(input) still works unchanged', async () => {
    // Backward compatibility: existing registrations in apps/api (triage,
    // approval, a2a) declare execute(input) only; they must keep working.
    const h = harness();
    h.tools.register(makeTool('legacy', async (input: unknown) => `echo:${JSON.stringify(input ?? null)}`));

    const plan = makePlan({
      name: 'legacy-tool',
      steps: [{ id: 's1', name: 'legacy', tool: 'legacy' }],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('completed');
    // The tool received the step's outputs ({}) as its only argument.
    expect(result.outputs['s1']).toBe('echo:{}');
  });

  it('stops a run that exceeds max steps', async () => {
    const h = harness();
    h.tools.register(makeTool('noop', async () => 'ok'));

    const plan = makePlan({
      name: 'budget-steps',
      steps: Array.from({ length: 5 }, (_, i) => ({
        id: `s${i}`,
        name: `step ${i}`,
        tool: 'noop',
      })),
      budgets: { maxSteps: 2 },
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('failed');
    expect(result.reason).toContain('budget-exceeded');
    const events = await h.audit.list(plan.id);
    expect(events.map((e) => e.event)).toContain('run.failed');
  });

  it('stops a run that exceeds wall time', async () => {
    const h = harness();
    h.tools.register(
      makeTool(
        'slow',
        async () => {
          h.advance(400); // each call burns 400ms of wall time
          return 'ok';
        },
        'write',
      ),
    );

    const plan = makePlan({
      name: 'budget-time',
      steps: Array.from({ length: 4 }, (_, i) => ({
        id: `s${i}`,
        name: `step ${i}`,
        tool: 'slow',
        idempotent: true,
      })),
      budgets: { maxWallTimeMs: 1000 },
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('failed');
    expect(result.reason).toContain('wall time');
  });
});

describe('orchestrator: dead-letter queue (AC 4)', () => {
  it('parks a run whose idempotent step exhausts retries, preserving checkpoint', async () => {
    const h = harness();
    h.tools.register(
      makeTool(
        'always-fails',
        async () => {
          throw new Error('permanent failure');
        },
        'write',
      ),
    );

    const plan = makePlan({
      name: 'park-me',
      steps: [{ id: 's1', name: 'doomed', tool: 'always-fails', idempotent: true, maxAttempts: 2 }],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('parked');
    const parked = await h.dlq.list();
    expect(parked).toHaveLength(1);
    expect(parked[0]!.runId).toBe(plan.id);
    expect(parked[0]!.error).toBe('permanent failure');
    // Checkpoint preserved for replay.
    const cp = await h.checkpoints.load(plan.id);
    expect(cp?.status).toBe('parked');

    const events = await h.audit.list(plan.id);
    expect(events.map((e) => e.event)).toContain('run.parked');
  });
});

describe('orchestrator: tool resolution', () => {
  it('fails loudly on an unknown tool', async () => {
    const h = harness();
    const plan = makePlan({
      name: 'bad-tool',
      steps: [{ id: 's1', name: 'ghost', tool: 'does-not-exist' }],
    });

    const result = await h.orchestrator.run(plan);

    expect(result.status).toBe('failed');
    expect(result.reason).toContain('unknown tool');
  });
});