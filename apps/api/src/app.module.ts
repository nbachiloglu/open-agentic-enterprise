import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { OrchestratorModule } from './orchestrator/orchestrator.module.js';
import { TriageModule } from './triage/triage.module.js';
import { ApprovalModule } from './approval/approval.module.js';
import { A2aModule } from './a2a/a2a.module.js';
import { DocsModule } from './docs/docs.module.js';

@Module({
  imports: [
    HealthModule,
    AuthModule,
    DocumentsModule,
    OrchestratorModule,
    TriageModule,
    ApprovalModule,
    A2aModule,
    DocsModule,
  ],
})
export class AppModule {}