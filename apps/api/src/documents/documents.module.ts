import { Body, Controller, Get, Module, Post, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  answerWithCitations,
  answerWithModel,
  chunkText,
  derivePricingMarker,
  probeEmbedder,
  selectProviders,
  type EmbeddingProvider,
  type PricingMarker,
  type ProviderBundle,
  type VectorStore,
} from '@relay/agents';
import type { Chunk, CitedAnswer } from '@relay/shared';
import { RolesGuard, RequireRoles } from '../auth/auth.module.js';
import { PgVectorStore, countForeignEmbedderChunks } from '../db/vector-store.js';

/**
 * Documents module: the RAG vertical slice behind HTTP (spec 000).
 * Upload -> chunk -> embed -> store; Ask -> retrieve -> cited answer or abstain.
 * Storage is Postgres+pgvector (ADR 0002, spec 001 AC 5): data survives
 * restarts; the VectorStore contract is unchanged from the in-memory store.
 *
 * Provider seam (roadmap Step 4; ADR 0004): the embedder and the answer
 * composer are selected once at startup from env (LLM_PROVIDER etc.). With
 * env unset the deterministic local provider is used. A startup dimension
 * probe checks the embedder: a wrong-size vector fails startup loudly; an
 * unreachable server does not block startup — upload/ask return 503 until
 * the server answers (no silent hash fallback: different vector space).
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
  /**
   * Startup dimension probe (ADR 0004). Resolves at boot:
   * - 'ok': embedder answers with the expected dimension;
   * - 'unavailable': server unreachable — upload/ask return 503 until it
   *   answers again (re-probed on the next request after a failure).
   * A wrong-size vector throws EmbeddingDimensionError: startup fails loudly.
   */
  private embedderProbe: Promise<'ok' | 'unavailable'> = this.runStartupProbe();
  /** Last model usage, for observability (PROJECT.md rank 5). */
  private lastUsage: {
    tokens: number;
    model: string;
    usageReported: boolean;
    /** Why cost is zero: 'none' = no pricing exists; 'reported' = provider reported (plan 3f). */
    pricing: PricingMarker;
  } | undefined;

  private async runStartupProbe(): Promise<'ok' | 'unavailable'> {
    try {
      const result = await probeEmbedder(this.embedder);
      if (result.status === 'unavailable') {
        console.warn(
          `[rag] embedding server unreachable at startup (${result.reason ?? 'unknown'}); ` +
            'upload/ask return 503 until it answers. No fallback to the hash embedder.',
        );
        // Log the embedding-space guard state (ADR 0004): chunks from another
        // embedder are ignored by retrieval; a non-zero count means re-embed.
        void countForeignEmbedderChunks(this.embedder.name).then((n) => {
          if (n > 0) {
            console.warn(
              `[rag] re-embed required: ${n} chunks from another embedder ` +
                `(active: ${this.embedder.name}); retrieval ignores them`,
            );
          }
        });
      }
      return result.status;
    } catch (err) {
      // EmbeddingDimensionError: misconfiguration — fail startup loudly.
      throw err;
    }
  }

  /** Resolve the probe; re-probe once after a failure so recovery is automatic. */
  private async ensureEmbedderAvailable(): Promise<void> {
    const status = await this.embedderProbe;
    if (status === 'ok') return;
    const result = await probeEmbedder(this.embedder);
    if (result.status === 'ok') {
      this.embedderProbe = Promise.resolve('ok');
      return;
    }
    throw new ServiceUnavailableException('AI service unavailable');
  }

  @Post('documents')
  @RequireRoles('admin', 'member')
  async upload(@Body() body: unknown): Promise<{ documentId: string; chunkCount: number }> {
    await this.ensureEmbedderAvailable();
    const schema = z.object({ title: z.string().min(1).max(200), text: z.string().min(1) });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return { documentId: '', chunkCount: 0 };
    }
    const documentId = randomUUID();
    const pieces = chunkText(parsed.data.text);
    const embeddings = await this.embedder.embed(pieces);
    const chunks: Array<Chunk & { embedding: number[]; embeddingModel: string }> = pieces.map(
      (text, i) => ({
        id: randomUUID(),
        documentId,
        documentTitle: parsed.data.title,
        text,
        ordinal: i,
        embedding: embeddings[i] ?? [],
        embeddingModel: this.embedder.name,
      }),
    );
    await this.store.upsert(chunks);
    return { documentId, chunkCount: chunks.length };
  }

  @Post('ask')
  @RequireRoles('admin', 'approver', 'member')
  async ask(@Body() body: unknown): Promise<CitedAnswer> {
    await this.ensureEmbedderAvailable();
    const parsed = AskSchema.safeParse(body);
    if (!parsed.success) {
      return { answer: 'Invalid question.', citations: [] };
    }
    // The retrieval threshold is an embedder PROPERTY (ADR 0004, plan 3e):
    // hash and real-model score ranges differ, so one shared threshold would
    // break the other mode. Values are eval-derived (rag.eval.test.ts).
    const question = parsed.data.question;
    const topK = parsed.data.topK ?? 5;
    const minScore = this.embedder.minScore;
    if (this.providers.composer) {
      const answer = await answerWithModel(
        {
          question,
          topK,
          minScore,
          onUsage: (usage) => {
            // Observability: record what the server reported. When a local
            // server sends no usage, tokens stay 0 and usageReported=false
            // notes that (PROJECT.md rank 5). The pricing marker says WHY
            // cost is zero: 'reported' when the provider reported usage,
            // else 'none' — no pricing exists (plan 3f / AC6).
            this.lastUsage = {
              tokens: usage?.totalTokens ?? 0,
              model: this.providers.modelName,
              usageReported: usage !== undefined,
              pricing: derivePricingMarker(usage),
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
  usage():
    | { tokens: number; model: string; usageReported: boolean; pricing: PricingMarker }
    | undefined {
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