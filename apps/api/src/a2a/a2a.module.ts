import {
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  Post,
} from '@nestjs/common';
import type { AgentCard, DelegationRequest, DelegationResult } from '@relay/shared';
import { DelegationRequestSchema } from '@relay/shared';
import { AgentRegistry, Delegator, LexicalClassifier } from '@relay/agents';
import { RequireRoles } from '../auth/auth.module.js';

/**
 * A2A delegation endpoints (spec 004, capability C5).
 *
 * GET /agents lists registered agent cards; POST /delegations performs a
 * checked delegation. All checks live in the Delegator (packages/agents);
 * this module is the HTTP seam only.
 */

export const AGENT_REGISTRY = 'relay:agent-registry';

/** Triage agent card: the first delegate, exposing the classify capability. */
export const TRIAGE_AGENT_ID = '33333333-3333-4333-8333-333333333333';
export const TRIAGE_AGENT_CARD: AgentCard = {
  id: TRIAGE_AGENT_ID,
  name: 'Triage Agent',
  version: '1.0.0',
  capabilities: ['classify'],
  maxBudget: { maxSteps: 3, maxWallTimeMs: 5_000 },
};

@Injectable()
export class AgentDirectory {
  readonly registry: AgentRegistry;
  private readonly delegator: Delegator;

  constructor() {
    this.registry = new AgentRegistry();
    this.delegator = new Delegator(this.registry);

    // Register the triage agent with a deterministic classify handler.
    const classifier = new LexicalClassifier();
    this.registry.register(TRIAGE_AGENT_CARD, async (input) => {
      const text = typeof input.text === 'string' ? input.text : '';
      return classifier.classify(text);
    });
  }

  listCards(): AgentCard[] {
    return this.registry.list();
  }

  async delegate(request: DelegationRequest): Promise<DelegationResult> {
    return this.delegator.delegate(request);
  }
}

@Controller()
export class A2aController {
  constructor(@Inject(AgentDirectory) private readonly directory: AgentDirectory) {}

  @Get('agents')
  @RequireRoles('admin', 'approver', 'member')
  listAgents(): { agents: AgentCard[] } {
    return { agents: this.directory.listCards() };
  }

  @Post('delegations')
  @RequireRoles('admin', 'approver', 'member')
  async delegate(@Body() body: unknown): Promise<DelegationResult> {
    const parsed = DelegationRequestSchema.safeParse(body);
    if (!parsed.success) {
      return { ok: false, reason: 'invalid delegation request' };
    }
    return this.directory.delegate(parsed.data);
  }
}

@Module({
  controllers: [A2aController],
  providers: [
    AgentDirectory,
    { provide: AGENT_REGISTRY, useFactory: () => new AgentRegistry() },
  ],
  exports: [AgentDirectory],
})
export class A2aModule {}