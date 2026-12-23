import {
  Body,
  Controller,
  Get,
  Inject,
  Module,
  OnModuleDestroy,
  Param,
  Post,
} from '@nestjs/common';
import { Queue, Worker, type Job } from 'bullmq';
import { z } from 'zod';
import { Orchestrator, makePlan, selectProviders } from '@relay/agents';
import type { RunPlan } from '@relay/shared';
import { ToolRegistry } from '@relay/tools';
import { RolesGuard, RequireRoles } from '../auth/auth.module.js';
import { PgAuditLog, PgCheckpointStore, PgDeadLetterQueue } from '../db/adapters.js';
import { ensureExtensions } from '../db/client.js';

/**
 * Orchestrator module (spec 001, Phase 2d): runs are enqueued on BullMQ and
 * executed by a worker; checkpoints, audit and dead letters persist in
 * Postgres. The worker is idempotent per run id: re-running a plan resumes
 * from its checkpoint (completed steps are skipped).
 */

export const RUN_QUEUE = 'relay.runs';

const StartRunSchema = z.object({
  name: z.string().min(1).max(200),
  steps: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        name: z.string().min(1).max(200),
        tool: z.string().min(1).max(100),
        idempotent: z.boolean().optional(),
        maxAttempts: z.number().int().min(1).max(10).optional(),
      }),
    )
    .min(1)
    .max(20),
  budgets: z
    .object({
      maxSteps: z.number().int().min(1).max(100).optional(),
      maxWallTimeMs: z.number().int().min(1000).max(600_000).optional(),
      // Token budget (review finding F3): enforced by the run loop against
      // usage steps report; 0 (makePlan default) means no cap.
      maxTokens: z.number().int().min(0).max(1_000_000).optional(),
    })
    .optional(),
});

export interface RunStatusView {
  runId: string;
  status: string;
  outputs: Record<string, unknown>;
  reason?: string;
}

/** Shared orchestrator wiring: one registry, one engine, Postgres ports. */
export function buildOrchestrator(): { orchestrator: Orchestrator; tools: ToolRegistry } {
  const tools = new ToolRegistry();
  // Provider seam (roadmap Step 4): observability metadata records the
  // selected model. Default env keeps 'local-hash-v1' with zero tokens/cost
  // (the Orchestrator default); LLM_PROVIDER=openai records the model name.
  // Tokens/cost stay 0 here: the orchestrator makes no model calls itself;
  // model-backed RAG usage is recorded by the documents module. The pricing
  // marker says WHY cost is zero: 'none' = no pricing exists (local/docker);
  // it becomes 'reported' only where a provider reports usage (plan 3f).
  const providers = selectProviders();
  const orchestrator = new Orchestrator({
    tools,
    checkpoints: new PgCheckpointStore(),
    audit: new PgAuditLog(),
    dlq: new PgDeadLetterQueue(),
    observability: {
      promptVersion: '1.0.0',
      model: providers.modelName,
      tokens: 0,
      cost: 0,
      toolCalls: [],
      pricing: 'none',
    },
  });
  return { orchestrator, tools };
}

export class RunsService implements OnModuleDestroy {
  readonly queue: Queue;
  readonly worker: Worker;
  readonly tools: ToolRegistry;
  private readonly orchestrator: Orchestrator;

  constructor() {
    const connection = { url: process.env.REDIS_URL ?? 'redis://localhost:6379' };
    this.queue = new Queue(RUN_QUEUE, { connection, prefix: 'relay' });
    const { orchestrator, tools } = buildOrchestrator();
    this.orchestrator = orchestrator;
    this.tools = tools;
    this.worker = new Worker(
      RUN_QUEUE,
      async (job: Job<{ plan: RunPlan }>) => {
        // Re-running the same plan id resumes from its checkpoint.
        return this.orchestrator.run(job.data.plan);
      },
      { connection, prefix: 'relay', concurrency: 4 },
    );
  }

  async start(plan: RunPlan): Promise<{ jobId: string }> {
    const job = await this.queue.add('run', { plan }, { jobId: plan.id });
    return { jobId: String(job.id) };
  }

  async status(runId: string): Promise<RunStatusView | undefined> {
    const cp = await new PgCheckpointStore().load(runId);
    if (!cp) return undefined;
    return { runId: cp.runId, status: cp.status, outputs: cp.outputs };
  }

  async auditTrail(runId: string) {
    return new PgAuditLog().list(runId);
  }

  async deadLetters() {
    return new PgDeadLetterQueue().list();
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker.close();
    await this.queue.close();
  }
}

@Controller('runs')
export class OrchestratorController {
  constructor(@Inject(RunsService) private readonly runs: RunsService) {}

  @Post()
  @RequireRoles('admin', 'member')
  async start(@Body() body: unknown): Promise<{ runId: string; jobId: string } | { error: string }> {
    const parsed = StartRunSchema.safeParse(body);
    if (!parsed.success) {
      return { error: 'invalid run request' };
    }
    const plan = makePlan({
      name: parsed.data.name,
      steps: parsed.data.steps.map((s) => ({
        id: s.id,
        name: s.name,
        tool: s.tool,
        ...(s.idempotent !== undefined ? { idempotent: s.idempotent } : {}),
        ...(s.maxAttempts !== undefined ? { maxAttempts: s.maxAttempts } : {}),
      })),
      ...(parsed.data.budgets
        ? {
            budgets: {
              ...(parsed.data.budgets.maxSteps !== undefined
                ? { maxSteps: parsed.data.budgets.maxSteps }
                : {}),
              ...(parsed.data.budgets.maxWallTimeMs !== undefined
                ? { maxWallTimeMs: parsed.data.budgets.maxWallTimeMs }
                : {}),
              ...(parsed.data.budgets.maxTokens !== undefined
                ? { maxTokens: parsed.data.budgets.maxTokens }
                : {}),
            },
          }
        : {}),
    });
    const { jobId } = await this.runs.start(plan);
    return { runId: plan.id, jobId };
  }

  @Get(':runId')
  @RequireRoles('admin', 'approver', 'member')
  async status(@Param('runId') runId: string): Promise<RunStatusView | { error: string }> {
    const view = await this.runs.status(runId);
    return view ?? { error: 'unknown run' };
  }

  @Get(':runId/audit')
  @RequireRoles('admin', 'approver')
  async audit(@Param('runId') runId: string) {
    return this.runs.auditTrail(runId);
  }

  @Get('dead-letters/list')
  @RequireRoles('admin', 'approver')
  async deadLetters() {
    return this.runs.deadLetters();
  }
}

@Module({
  controllers: [OrchestratorController],
  providers: [RunsService],
  exports: [RunsService],
})
export class OrchestratorModule {}

/** Ensure the vector extension exists once at startup (idempotent). */
export async function initDbExtensions(): Promise<void> {
  await ensureExtensions();
}