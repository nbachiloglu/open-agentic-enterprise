/**
 * Embedding providers. Phase 1 ships a deterministic local provider so the
 * vertical slice runs without any API key or spend (PROJECT.md gate).
 * A real provider (e.g. an API embeddings model) plugs in behind this
 * interface in Phase 2+; model IDs are pinned, never "latest".
 */

/**
 * The one embedding dimension for every mode (ADR 0004): local hash, docker
 * and cloud all use 768, so the database column is vector(768) once and
 * switching modes needs no second migration. A code constant, not env: the
 * DB column cannot follow an env var and migrations must be reproducible.
 */
export const EMBEDDING_DIMENSIONS = 768;

export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  /**
   * Retrieval threshold: the minimum cosine score for a chunk to count as
   * evidence (ADR 0004). An embedder PROPERTY, not env: hash and real-model
   * score ranges differ, so one shared threshold would break the other mode.
   * Values are eval-derived (packages/agents/src/rag.eval.test.ts, plan 3e).
   */
  readonly minScore: number;
  embed(texts: string[]): Promise<number[][]>;
}

/**
 * Deterministic hashing embedding: splits text into n-grams, hashes each,
 * accumulates into a fixed-size vector, L2-normalizes. Not semantic — it is
 * a stand-in that makes the RAG pipeline testable end-to-end offline.
 * Replaced by a real embedding model before any production use (PLAN.md).
 * Runs at the shared EMBEDDING_DIMENSIONS so all modes share one schema.
 */
export class LocalHashEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'local-hash';
  readonly dimensions: number;
  /**
   * 0.35 keeps the Phase 1 abstain behavior at 768 dims (plan 3e, AC2): the
   * hash embedder is lexical, so unrelated questions still share some n-gram
   * overlap; this threshold was tuned so irrelevant questions abstain.
   */
  readonly minScore = 0.35;

  constructor(dimensions = EMBEDDING_DIMENSIONS) {
    this.dimensions = dimensions;
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }

  private embedOne(text: string): number[] {
    const vec = new Array<number>(this.dimensions).fill(0);
    const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
    const grams = this.ngrams(normalized, 3);
    for (const gram of grams.length > 0 ? grams : [normalized]) {
      const idx = this.hash(gram) % this.dimensions;
      vec[idx] = (vec[idx] ?? 0) + 1;
    }
    const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
    return vec.map((v) => v / norm);
  }

  private ngrams(text: string, n: number): string[] {
    const grams: string[] = [];
    for (let i = 0; i + n <= text.length; i++) {
      grams.push(text.slice(i, i + n));
    }
    return grams;
  }

  private hash(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }
}

/** Cosine similarity between two equal-length vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error('vector dimension mismatch');
  }
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
    na += (a[i] ?? 0) ** 2;
    nb += (b[i] ?? 0) ** 2;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}