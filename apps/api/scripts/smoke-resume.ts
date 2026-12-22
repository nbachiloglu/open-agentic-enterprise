/**
 * Phase 2 check (PLAN.md): a scripted run survives a simulated tool failure
 * and resumes from checkpoint.
 *
 * Run with:
 *   pnpm --filter @relay/api exec tsx scripts/smoke-resume.ts
 * Requires DATABASE_URL and Redis to be up (docker compose).
 *
 * The script:
 *  1. Runs a two-step plan with maxSteps=1 so step one completes and is
 *     checkpointed, then the run fails with budget-exceeded (simulating a
 *     process that dies mid-flight).
 *  2. Builds a fresh orchestrator (new process equivalent) and re-runs the
 *     same plan id. The resume must skip step one and finish the run.
 */
import { randomUUID } from 'node:crypto';
import { Orchestrator, makePlan } from '@relay/agents';
import { ToolRegistry } from '@relay/tools';
import { PgAuditLog, PgCheckpointStore, PgDeadLetterQueue } from '../src/db/adapters.js';
import { closeDb } from '../src/db/client.js';

const runId = randomUUID();
let firstCalls = 0;
let secondCalls = 0;

function makeTools(): ToolRegistry {
  const tools = new ToolRegistry();
  tools.register({
    name: 'first',
    description: 'first step',
    effect: 'read',
    inputSchema: undefined as never,
    execute: async () => {
      firstCalls += 1;
      return 'done-first';
    },
  });
  tools.register({
    name: 'second',
    description: 'second step',
    effect: 'read',
    inputSchema: undefined as never,
    execute: async () => {
      secondCalls += 1;
      return 'done-second';
    },
  });
  return tools;
}

function makeOrchestrator(): Orchestrator {
  return new Orchestrator({
    tools: makeTools(),
    checkpoints: new PgCheckpointStore(),
    audit: new PgAuditLog(),
    dlq: new PgDeadLetterQueue(),
  });
}

async function main(): Promise<void> {
  const plan = makePlan({
    name: 'resume-smoke',
    steps: [
      { id: 's1', name: 'first step', tool: 'first', idempotent: true },
      { id: 's2', name: 'second step', tool: 'second', idempotent: true },
    ],
  });
  plan.id = runId;

  // Phase A: run with a one-step budget. Step one completes and is
  // checkpointed; the run then fails with budget-exceeded, simulating a
  // process that dies mid-flight.
  const partial = makePlan({
    name: 'resume-smoke',
    steps: plan.steps,
    budgets: { maxSteps: 1 },
  });
  partial.id = runId;
  const partialResult = await makeOrchestrator().run(partial);
  if (partialResult.status !== 'failed' || !partialResult.reason?.includes('budget')) {
    throw new Error(`expected budget failure, got ${JSON.stringify(partialResult)}`);
  }
  if (firstCalls !== 1) {
    throw new Error(`expected first step to run once, ran ${firstCalls}`);
  }

  // Phase B: fresh orchestrator (new process) resumes from the checkpoint.
  const result = await makeOrchestrator().run(plan);
  if (result.status !== 'completed') {
    throw new Error(`expected completed, got ${JSON.stringify(result)}`);
  }
  if (firstCalls !== 1) {
    throw new Error(`resume re-executed step one (firstCalls=${firstCalls})`);
  }
  if (secondCalls !== 1) {
    throw new Error(`expected second step to run once, ran ${secondCalls}`);
  }
  console.log(
    `smoke-resume: PASS runId=${runId} firstCalls=${firstCalls} secondCalls=${secondCalls} status=${result.status}`,
  );
  await closeDb();
}

void main();