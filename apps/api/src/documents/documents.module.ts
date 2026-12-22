import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  answerWithCitations,
  answerWithModel,
  chunkText,
  selectProviders,
  type EmbeddingProvider,
  type ProviderBundle,
  type VectorStore,
} from '@relay/agents';
import type { Chunk, CitedAnswer } from '@relay/shared';
import { RolesGuard, RequireRoles } from '../auth/auth.module.js';
import { PgVectorStore } from '../db/vector-store.js';

/**
 * Documents module: the RAG vertical slice behind HTTP (spec 000).
 * Upload -> chunk -> embed -> store; Ask -> retrieve -> cited answer or abstain.
 * Storage is Postgres+pgvector (ADR 0002, spec 001 AC 5): data survives
 * restarts; the VectorStore contract is unchanged from the in-memory store.
 *
 * Provider seam (roadmap Step 4): the embedder and the answer composer are
 * selected once at startup from env (LLM_PROVIDER etc.). With env unset the
 * deterministic local provider is used — behavior is unchanged (ADR 0003).
 */

const AskSchema = z.object({
  question: z.string().min(3).max(2000),
  topK: z.number().int().min(1).max(20).optional(),
});

@Controller()
export class DocumentsController {
  private readonly store: VectorStore = new PgVectorStore();
  private readonly providers: ProviderBundle = selectProviders();
  private readonly embedder: EmbeddingProvider = this.providers.embedder;
  /** Last model usage, for observability (PROJECT.md rank 5). */
  private lastUsage: { tokens: number; model: string; usageReported: boolean } | undefined;

  @Post('documents')
  @RequireRoles('admin', 'member')
  async upload(@Body() body: unknown): Promise<{ documentId: string; chunkCount: number }> {
    const schema = z.object({ title: z.string().min(1).max(200), text: z.string().min(1) });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return { documentId: '', chunkCount: 0 };
    }
    const documentId = randomUUID();
    const pieces = chunkText(parsed.data.text);
    const embeddings = await this.embedder.embed(pieces);
    const chunks: Array<Chunk & { embedding: number[] }> = pieces.map((text, i) => ({
      id: randomUUID(),
      documentId,
      documentTitle: parsed.data.title,
      text,
      ordinal: i,
      embedding: embeddings[i] ?? [],
    }));
    await this.store.upsert(chunks);
    return { documentId, chunkCount: chunks.length };
  }

  @Post('ask')
  @RequireRoles('admin', 'approver', 'member')
  async ask(@Body() body: unknown): Promise<CitedAnswer> {
    const parsed = AskSchema.safeParse(body);
    if (!parsed.success) {
      return { answer: 'Invalid question.', citations: [] };
    }
    // minScore 0.35: the hash embedder (ADR 0003) is lexical, not semantic,
    // so unrelated questions still share some n-gram overlap. The threshold
    // is tuned so irrelevant questions abstain; revisit with real embeddings.
    const question = parsed.data.question;
    const topK = parsed.data.topK ?? 5;
    const minScore = 0.35;
    if (this.providers.composer) {
      const answer = await answerWithModel(
        {
          question,
          topK,
          minScore,
          onUsage: (usage) => {
            // Observability: record what the server reported. When a local
            // server sends no usage, tokens stay 0 and usageReported=false
            // notes that (PROJECT.md rank 5).
            this.lastUsage = {
              tokens: usage?.totalTokens ?? 0,
              model: this.providers.modelName,
              usageReported: usage !== undefined,
            };
          },
        },
        this.store,
        this.embedder,
        this.providers.composer,
      );
      return answer;
    }
    return answerWithCitations({ question, topK, minScore }, this.store, this.embedder);
  }

  /** Observability peek for the model-backed path (undefined = default). */
  usage(): { tokens: number; model: string; usageReported: boolean } | undefined {
    return this.lastUsage;
  }

  @Get('health/rag')
  ragHealth(): { status: string } {
    return { status: 'ok' };
  }
}

@Module({
  controllers: [DocumentsController],
  imports: [],
})
export class DocumentsModule {}