import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DocumentsModule } from './documents/documents.module.js';

@Module({
  imports: [HealthModule, AuthModule, DocumentsModule],
})
export class AppModule {}