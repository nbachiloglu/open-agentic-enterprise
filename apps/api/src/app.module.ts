import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { OrchestratorModule } from './orchestrator/orchestrator.module.js';
import { TriageModule } from './triage/triage.module.js';
import { ApprovalModule } from './approval/approval.module.js';

@Module({
  imports: [HealthModule, AuthModule, DocumentsModule, OrchestratorModule, TriageModule, ApprovalModule],
})
export class AppModule {}