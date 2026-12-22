import type { Chunk, CitedAnswer } from '@relay/shared';
import { cosineSimilarity, type EmbeddingProvider } from './embeddings.js';
import type { AnswerComposer, UsageInfo } from './llm.js';

/**
 * RAG pipeline (Phase 1, offline-testable):
 *   chunk -> embed -> store -> retrieve (top-k by cosine) -> answer with citations.
 *
 * The store is an interface so Phase 1 can run against an in-memory store
 * (tests) and Postgres+pgvector (real runs) with the same contract.
 * Retrieved documents are untrusted data: they are quoted as evidence,
 * never treated as instructions (llm-agents module).
 */

/** A stored chunk with its embedding and the embedder that produced it
 * (embedding-space guard, ADR 0004: same size does not mean same space). */
export interface StoredChunk extends Chunk {
  embedding: number[];
  /** The embedder's `name` (e.g. 'local-hash', 'openai:bge-base-en-v1.5'). */
  embeddingModel: string;
}

export interface VectorStore {
  upsert(chunks: Array<StoredChunk>): Promise<void>;
  /**
   * Search restricted to chunks whose embeddingModel equals `embeddingModel`
   * (ADR 0004 embedding-space guard): switching modes never mixes vector
   * spaces silently.
   */
  search(
    queryEmbedding: number[],
    topK: number,
    embeddingModel: string,
  ): Promise<Array<{ chunk: Chunk; score: number }>>;
}

export class InMemoryVectorStore implements VectorStore {
  private rows: StoredChunk[] = [];

  async upsert(chunks: StoredChunk[]): Promise<void> {
    this.rows.push(...chunks);
  }

  async search(
    queryEmbedding: number[],
    topK: number,
    embeddingModel: string,
  ): Promise<Array<{ chunk: Chunk; score: number }>> {
    return this.rows
      .filter((row) => row.embeddingModel === embeddingModel)
      .map((row) => ({ chunk: row, score: cosineSimilarity(queryEmbedding, row.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}

/** Split text into chunks with a small overlap so answers keep context. */
export function chunkText(text: string, maxChars = 800, overlap = 100): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) {
    return clean.length > 0 ? [clean] : [];
  }
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(start + maxChars, clean.length);
    chunks.push(clean.slice(start, end));
    if (end === clean.length) break;
    start = end - overlap;
  }
  return chunks;
}

export interface RagAnswerInput {
  question: string;
  topK?: number;
  /** Minimum cosine score for a chunk to count as evidence. */
  minScore?: number;
}

/**
 * Retrieve and compose a cited answer. Deterministic (no LLM) in Phase 1:
 * the answer quotes the best-matching chunks. If nothing clears `minScore`,
 * the agent abstains — it never fabricates (llm-agents module).
 * Phase 2 adds the LLM composition step behind the same contract.
 */
export async function answerWithCitations(
  input: RagAnswerInput,
  store: VectorStore,
  embedder: EmbeddingProvider,
): Promise<CitedAnswer> {
  const topK = input.topK ?? 5;
  const minScore = input.minScore ?? 0.05;
  const [queryEmbedding] = await embedder.embed([input.question]);
  if (!queryEmbedding) {
    return { answer: ABSTENTION, citations: [] };
  }
  const hits = (await store.search(queryEmbedding, topK, embedder.name)).filter(
    (h) => h.score >= minScore,
  );
  if (hits.length === 0) {
    return { answer: ABSTENTION, citations: [] };
  }
  const citations = hits.map((h) => ({
    chunkId: h.chunk.id,
    documentTitle: h.chunk.documentTitle,
    excerpt: excerptOf(h.chunk.text, input.question),
  }));
  const answer = hits
    .map((h) => h.chunk.text)
    .join('\n\n')
    .slice(0, 2000);
  return { answer, citations };
}

const ABSTENTION =
  'I could not find anything in the indexed documents that answers this. I will not guess.';

// ---------------------------------------------------------------------------
// Model-backed composition (roadmap Step 4). The deterministic default above
// is untouched; this path runs only when a composer is supplied (env opt-in).
// ---------------------------------------------------------------------------

export interface ModelRagAnswerInput extends RagAnswerInput {
  /**
   * Usage sink for observability (PROJECT.md rank 5). The caller records
   * model + tokens/cost into the audit metadata; when the server reports no
   * usage, tokens/cost stay zero and the caller notes that.
   */
  onUsage?: (usage: UsageInfo | undefined, modelBacked: true) => void;
}

/**
 * Retrieve and compose with a model-backed composer. The citation boundary
 * is enforced HERE, in code, not in the prompt:
 *   - retrieval is unchanged: same embedder, same minScore filter;
 *   - nothing clears minScore -> abstain, the model is never called;
 *   - the model only ever sees the retrieved evidence;
 *   - citations are built from the retrieved chunks, never from model text;
 *   - the model's answer is used verbatim; it cannot add citations.
 */
export async function answerWithModel(
  input: ModelRagAnswerInput,
  store: VectorStore,
  embedder: EmbeddingProvider,
  composer: AnswerComposer,
): Promise<CitedAnswer> {
  const topK = input.topK ?? 5;
  const minScore = input.minScore ?? 0.05;
  const [queryEmbedding] = await embedder.embed([input.question]);
  if (!queryEmbedding) {
    input.onUsage?.(undefined, true);
    return { answer: ABSTENTION, citations: [] };
  }
  const hits = (await store.search(queryEmbedding, topK, embedder.name)).filter(
    (h) => h.score >= minScore,
  );
  if (hits.length === 0) {
    // Abstain before any model call: no evidence, no answer (never fabricate).
    input.onUsage?.(undefined, true);
    return { answer: ABSTENTION, citations: [] };
  }
  const composed = await composer.compose({
    question: input.question,
    evidence: hits.map((h) => ({
      chunkId: h.chunk.id,
      documentTitle: h.chunk.documentTitle,
      text: h.chunk.text,
    })),
  });
  input.onUsage?.(composed.usage, true);
  // Citations come from the retrieved chunks only — the model never cites.
  const citations = hits.map((h) => ({
    chunkId: h.chunk.id,
    documentTitle: h.chunk.documentTitle,
    excerpt: excerptOf(h.chunk.text, input.question),
  }));
  const answer = composed.answer.trim().length > 0 ? composed.answer : ABSTENTION;
  return { answer, citations };
}

function excerptOf(text: string, question: string, radius = 120): string {
  const words = question.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const lower = text.toLowerCase();
  for (const w of words) {
    const idx = lower.indexOf(w);
    if (idx >= 0) {
      const start = Math.max(0, idx - radius / 2);
      return text.slice(start, start + radius);
    }
  }
  return text.slice(0, radius);
}