import { describe, expect, it } from 'vitest';
import { InMemoryVectorStore, answerWithCitations, chunkText } from './rag.js';
import { LocalHashEmbeddingProvider } from './embeddings.js';
import type { Chunk } from '@relay/shared';

const embedder = new LocalHashEmbeddingProvider();

function makeChunk(id: string, title: string, text: string, ordinal = 0): Chunk & { embedding?: number[] } {
  return { id, documentId: 'doc-1', documentTitle: title, text, ordinal };
}

describe('chunkText', () => {
  it('returns a single chunk for short text', () => {
    expect(chunkText('hello world')).toEqual(['hello world']);
  });

  it('returns nothing for empty text', () => {
    expect(chunkText('   ')).toEqual([]);
  });

  it('splits long text with overlap and keeps all content', () => {
    const long = 'word '.repeat(500).trim();
    const chunks = chunkText(long, 800, 100);
    expect(chunks.length).toBeGreaterThan(1);
    const rejoined = chunks.join(' ');
    expect(rejoined).toContain('word word word');
  });
});

describe('answerWithCitations', () => {
  it('answers with citations when the question matches indexed content', async () => {
    const store = new InMemoryVectorStore();
    const text =
      'The refund policy states that customers may return items within thirty days for a full refund.';
    const chunk = makeChunk('11111111-1111-4111-8111-111111111111', 'Policy', text);
    const [embedding] = await embedder.embed([text]);
    await store.upsert([{ ...chunk, embedding: embedding ?? [], embeddingModel: embedder.name }]);

    const result = await answerWithCitations(
      { question: 'what is the refund policy', topK: 3 },
      store,
      embedder,
    );

    expect(result.citations.length).toBeGreaterThan(0);
    expect(result.citations[0]?.documentTitle).toBe('Policy');
    expect(result.answer).toContain('refund');
  });

  it('abstains when nothing matches (never fabricates)', async () => {
    const store = new InMemoryVectorStore();
    const text = 'The cafeteria serves lunch from twelve to two.';
    const chunk = makeChunk('22222222-2222-4222-8222-222222222222', 'Cafeteria', text);
    const [embedding] = await embedder.embed([text]);
    await store.upsert([{ ...chunk, embedding: embedding ?? [], embeddingModel: embedder.name }]);

    const result = await answerWithCitations(
      { question: 'quantum chromodynamics lattice calculations', topK: 3, minScore: 0.5 },
      store,
      embedder,
    );

    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/could not find/i);
  });
});