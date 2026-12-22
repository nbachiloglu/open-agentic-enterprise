import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ApprovalRequest } from '@relay/shared';
import type { AuditEvent, AuditLog } from '@relay/agents';
import { ToolRegistry } from '@relay/tools';
import { RolesGuard, RequireRoles, CurrentUser, type Session } from '../auth/auth.module.js';
import { PgApprovalStore, PgAuditLog } from '../db/adapters.js';

/**
 * Approval inbox + action agent (spec 003, capabilities C3/C4).
 *
 * The approval gate is code, never a prompt: an action executes only when an
 * approval row says `approved`. Decisions are immutable. Every execution
 * records before/after state in the audit log (`action.executed`).
 */

// ---------------------------------------------------------------------------
// DI tokens (declared before use)
// ---------------------------------------------------------------------------

export const APPROVALS = 'relay:approvals';
export const TOOLS = 'relay:tools';
export const AUDIT = 'relay:audit';

// ---------------------------------------------------------------------------
// Ports (in-memory implementations for tests; Postgres in production)
// ---------------------------------------------------------------------------

export interface ApprovalStore {
  create(request: {
    id: string;
    itemId: string;
    toolName: string;
    input: Record<string, unknown>;
  }): Promise<ApprovalRequest>;
  get(id: string): Promise<ApprovalRequest | undefined>;
  listPending(): Promise<ApprovalRequest[]>;
  decide(id: string, decision: 'approved' | 'rejected', by: string): Promise<boolean>;
  markExecuted(id: string): Promise<void>;
}

export class InMemoryApprovalStore implements ApprovalStore {
  private rows = new Map<string, ApprovalRequest>();

  async create(request: {
    id: string;
    itemId: string;
    toolName: string;
    input: Record<string, unknown>;
  }): Promise<ApprovalRequest> {
    const row: ApprovalRequest = {
      id: request.id,
      itemId: request.itemId,
      toolName: request.toolName,
      input: request.input,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.rows.set(request.id, row);
    return row;
  }

  async get(id: string): Promise<ApprovalRequest | undefined> {
    return this.rows.get(id);
  }

  async listPending(): Promise<ApprovalRequest[]> {
    return [...this.rows.values()].filter((r) => r.status === 'pending');
  }

  async decide(id: string, decision: 'approved' | 'rejected', by: string): Promise<boolean> {
    const row = this.rows.get(id);
    if (!row || row.status !== 'pending') return false;
    row.status = decision;
    row.decidedBy = by;
    row.decidedAt = new Date().toISOString();
    return true;
  }

  async markExecuted(id: string): Promise<void> {
    const row = this.rows.get(id);
    if (row) row.executedAt = new Date().toISOString();
  }
}

export class InMemoryAuditLog implements AuditLog {
  events: AuditEvent[] = [];

  async append(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }

  async list(runId: string): Promise<AuditEvent[]> {
    return this.events.filter((e) => e.runId === runId);
  }
}

// ---------------------------------------------------------------------------
// Action agent
// ---------------------------------------------------------------------------

export class ActionExecutionError extends Error {}

/**
 * Action agent (spec 003): executes approved actions through the ToolRegistry
 * with before/after recording. Refuses anything not approved (AC 1).
 */
@Injectable()
export class ActionAgent {
  constructor(
    @Inject(APPROVALS) private readonly approvals: ApprovalStore,
    @Inject(TOOLS) private readonly tools: ToolRegistry,
    @Inject(AUDIT) private readonly audit: AuditLog,
  ) {}

  /** Propose an action: creates a pending approval. No side effect yet. */
  async propose(itemId: string, toolName: string, input: Record<string, unknown>): Promise<ApprovalRequest> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      throw new ActionExecutionError(`unknown tool: ${toolName}`);
    }
    return this.approvals.create({ id: randomUUID(), itemId, toolName, input });
  }

  /** Execute an approved action exactly once, recording before/after. */
  async execute(approvalId: string): Promise<{ before: unknown; after: unknown }> {
    const approval = await this.approvals.get(approvalId);
    if (!approval) {
      throw new ActionExecutionError(`unknown approval: ${approvalId}`);
    }
    // The gate: only approved actions execute (spec 003 AC 1).
    if (approval.status !== 'approved') {
      throw new ActionExecutionError(`approval not granted: status=${approval.status}`);
    }
    if (approval.executedAt) {
      throw new ActionExecutionError('approval already executed');
    }
    const tool = this.tools.get(approval.toolName);
    if (!tool) {
      throw new ActionExecutionError(`unknown tool: ${approval.toolName}`);
    }

    const before = await this.snapshot();
    const after = await tool.execute(approval.input);
    await this.approvals.markExecuted(approval.id);
    await this.audit.append({
      id: randomUUID(),
      runId: approval.itemId,
      event: 'action.executed',
      at: new Date().toISOString(),
      detail: { approvalId: approval.id, toolName: approval.toolName, before, after },
    });
    return { before, after };
  }

  /** Current connector state, recorded as `before` in the audit event. */
  private async snapshot(): Promise<unknown> {
    const listTool = this.tools.get('tickets.list');
    return listTool ? listTool.execute({}) : null;
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

@Injectable()
export class ApprovalService {
  constructor(
    @Inject(APPROVALS) private readonly approvals: ApprovalStore,
    @Inject(TOOLS) private readonly tools: ToolRegistry,
    @Inject(AUDIT) private readonly audit: AuditLog,
  ) {}

  async propose(itemId: string, toolName: string, input: Record<string, unknown>): Promise<ApprovalRequest> {
    const agent = new ActionAgent(this.approvals, this.tools, this.audit);
    return agent.propose(itemId, toolName, input);
  }

  async listPending(): Promise<ApprovalRequest[]> {
    return this.approvals.listPending();
  }

  async decide(id: string, decision: 'approved' | 'rejected', by: string): Promise<ApprovalRequest> {
    const existing = await this.approvals.get(id);
    if (!existing) {
      throw new NotFoundException('approval not found');
    }
    // Decisions are immutable (spec 003 AC 3).
    if (existing.status !== 'pending') {
      throw new ForbiddenException(`approval already decided: ${existing.status}`);
    }
    const decided = await this.approvals.decide(id, decision, by);
    if (!decided) {
      throw new ForbiddenException('approval already decided');
    }
    await this.audit.append({
      id: randomUUID(),
      runId: existing.itemId,
      event: `approval.${decision}`,
      at: new Date().toISOString(),
      detail: { approvalId: id, decidedBy: by },
    });
    return (await this.approvals.get(id))!;
  }
}

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

const ProposeSchema = z.object({
  itemId: z.string().uuid(),
  toolName: z.string().min(1).max(100),
  input: z.record(z.unknown()),
});

@Controller('approvals')
export class ApprovalController {
  constructor(@Inject(ApprovalService) private readonly service: ApprovalService) {}

  @Post()
  @RequireRoles('admin', 'member')
  async propose(@Body() body: unknown): Promise<ApprovalRequest | { error: string }> {
    const parsed = ProposeSchema.safeParse(body);
    if (!parsed.success) {
      return { error: 'invalid approval request' };
    }
    return this.service.propose(parsed.data.itemId, parsed.data.toolName, parsed.data.input);
  }

  @Get()
  @RequireRoles('admin', 'approver')
  async list(): Promise<ApprovalRequest[]> {
    return this.service.listPending();
  }

  @Post(':id/approve')
  @RequireRoles('admin', 'approver')
  async approve(@Param('id') id: string, @CurrentUser() user: Session | undefined): Promise<ApprovalRequest> {
    return this.service.decide(id, 'approved', user?.email ?? 'unknown');
  }

  @Post(':id/reject')
  @RequireRoles('admin', 'approver')
  async reject(@Param('id') id: string, @CurrentUser() user: Session | undefined): Promise<ApprovalRequest> {
    return this.service.decide(id, 'rejected', user?.email ?? 'unknown');
  }
}

// ---------------------------------------------------------------------------
// Module
// ---------------------------------------------------------------------------

@Module({
  controllers: [ApprovalController],
  providers: [
    ApprovalService,
    ActionAgent,
    { provide: APPROVALS, useClass: PgApprovalStore },
    { provide: AUDIT, useClass: PgAuditLog },
    { provide: TOOLS, useValue: new ToolRegistry() },
  ],
  exports: [ApprovalService, ActionAgent],
})
export class ApprovalModule {}