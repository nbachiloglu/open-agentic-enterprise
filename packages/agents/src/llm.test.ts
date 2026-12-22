import { describe, expect, it } from 'vitest';
import {
  OpenAiClient,
  OpenAiEmbeddingProvider,
  readLlmConfig,
  selectProviders,
  type FetchLike,
} from './llm.js';
import { LocalHashEmbeddingProvider } from './embeddings.js';
import { InMemoryVectorStore, answerWithCitations, answerWithModel, chunkText } from './rag.js';
import type { Chunk } from '@relay/shared';

/**
 * Provider seam tests (roadmap Step 4). Every model call goes through an
 * injected fake fetch — tests NEVER hit a real server (PROJECT.md).
 */

interface FakeCall {
  url: string;
  body: Record<string, unknown>;
}

/** Build a fake fetch that answers embeddings/chat from canned responses. */
function fakeFetch(responses: {
  embeddings?: { vectors: number[][]; usage?: { prompt_tokens: number } };
  chat?: { content: string; usage?: Record<string, unknown> };
}): { fetchImpl: FetchLike; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    calls.push({ url, body });
    let payload: Record<string, unknown>;
    if (url.endsWith('/embeddings')) {
      const input = body['input'];
      const texts = Array.isArray(input) ? input : [input];
      const vectors =
        responses.embeddings?.vectors ?? texts.map(() => [0, 0, 0]);
      payload = {
        data: vectors.map((embedding, index) => ({ index, embedding })),
        ...(responses.embeddings?.usage ? { usage: responses.embeddings.usage } : {}),
      };
    } else {
      payload = {
        choices: [{ message: { content: responses.chat?.content ?? 'ok' } }],
        ...(responses.chat?.usage ? { usage: responses.chat.usage } : {}),
      };
    }
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetchImpl, calls };
}

const OPENAI_ENV: NodeJS.ProcessEnv = {
  LLM_PROVIDER: 'openai',
  OPENAI_BASE_URL: 'http://fake-server/v1',
  OPENAI_API_KEY: 'sk-fake',
  LLM_MODEL: 'test-model',
};

// ---------------------------------------------------------------------------
// Provider selection from env
// ---------------------------------------------------------------------------

describe('readLlmConfig / selectProviders', () => {
  it('defaults to the deterministic local provider when env is unset', () => {
    const cfg = readLlmConfig({});
    expect(cfg.provider).toBe('local');
    const bundle = selectProviders({});
    expect(bundle.modelBacked).toBe(false);
    expect(bundle.composer).toBeUndefined();
    expect(bundle.modelName).toBe('local-hash-v1');
    expect(bundle.embedder).toBeInstanceOf(LocalHashEmbeddingProvider);
  });

  it('treats LLM_PROVIDER=local and LLM_PROVIDER=hash as the default', () => {
    for (const value of ['local', 'hash', 'LOCAL', '']) {
      const bundle = selectProviders({ LLM_PROVIDER: value });
      expect(bundle.modelBacked).toBe(false);
      expect(bundle.embedder).toBeInstanceOf(LocalHashEmbeddingProvider);
    }
  });

  it('selects the OpenAI provider when LLM_PROVIDER=openai', () => {
    const { fetchImpl, calls } = fakeFetch({ embeddings: { vectors: [[1, 0]] } });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    expect(bundle.modelBacked).toBe(true);
    expect(bundle.modelName).toBe('test-model');
    expect(bundle.composer).toBeDefined();
    expect(bundle.embedder).toBeInstanceOf(OpenAiEmbeddingProvider);
    expect(bundle.embedder.name).toBe('openai:test-model');
    expect(calls).toHaveLength(0); // selection itself makes no calls
  });

  it('the default embedder is byte-for-byte the Phase 1 hash embedder', async () => {
    // Same input, same output as a fresh LocalHashEmbeddingProvider: the
    // default path is provably unchanged (roadmap Step 4 constraint).
    const selected = selectProviders({}).embedder;
    const reference = new LocalHashEmbeddingProvider();
    const text = 'The refund policy states that customers may return items.';
    expect(await selected.embed([text])).toEqual(await reference.embed([text]));
  });
});

// ---------------------------------------------------------------------------
// OpenAI client (fake fetch)
// ---------------------------------------------------------------------------

describe('OpenAiClient', () => {
  it('posts to {baseUrl}/embeddings and preserves input order', async () => {
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: [[0.1, 0.9], [0.5, 0.5]], usage: { prompt_tokens: 7 } },
    });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      fetchImpl,
    });
    const result = await client.embed(['alpha', 'beta'], 'embed-model');
    expect(calls[0]?.url).toBe('http://fake-server/v1/embeddings');
    expect(calls[0]?.body['model']).toBe('embed-model');
    expect(result.vectors).toEqual([[0.1, 0.9], [0.5, 0.5]]);
    expect(result.tokens).toBe(7);
  });

  it('throws on a non-2xx response', async () => {
    const fetchImpl: FetchLike = async () =>
      new Response('nope', { status: 500, statusText: 'Server Error' });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      fetchImpl,
    });
    await expect(client.embed(['x'])).rejects.toThrow(/500/);
  });

  it('requires LLM_MODEL when the provider is openai', () => {
    expect(
      () =>
        new OpenAiClient({ baseUrl: 'http://x/v1', apiKey: 'k', model: '' }),
    ).toThrow(/LLM_MODEL/);
  });

  it('chat returns text and usage when the server reports it', async () => {
    const { fetchImpl, calls } = fakeFetch({
      chat: { content: 'the answer', usage: { total_tokens: 42 } },
    });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      fetchImpl,
    });
    const result = await client.chat([{ role: 'user', content: 'q' }]);
    expect(calls[0]?.url).toBe('http://fake-server/v1/chat/completions');
    expect(result.text).toBe('the answer');
    expect(result.usage?.totalTokens).toBe(42);
  });

  it('chat returns no usage when the server reports none', async () => {
    const { fetchImpl } = fakeFetch({ chat: { content: 'the answer' } });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      fetchImpl,
    });
    const result = await client.chat([{ role: 'user', content: 'q' }]);
    expect(result.usage).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Model-backed RAG path: abstention + citation boundary
// ---------------------------------------------------------------------------

function makeChunk(id: string, title: string, text: string): Chunk {
  return { id, documentId: 'doc-1', documentTitle: title, text, ordinal: 0 };
}

describe('answerWithModel (model-backed path)', () => {
  it('abstains and never calls the model when retrieval returns nothing', async () => {
    const { fetchImpl, calls } = fakeFetch({ chat: { content: 'should not be used' } });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    // Store nothing: retrieval can only return empty hits.
    const usageSeen: Array<unknown> = [];
    const result = await answerWithModel(
      { question: 'anything at all', minScore: 0.35, onUsage: (u) => usageSeen.push(u) },
      store,
      bundle.embedder,
      bundle.composer!,
    );
    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/could not find/i);
    // No chat call was made: abstention happens before the model call.
    expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(0);
    expect(usageSeen).toEqual([undefined]);
  });

  it('abstains when hits fall below minScore (boundary unchanged)', async () => {
    // The fake returns a query vector orthogonal to the stored one, so the
    // cosine score is 0 < minScore: retrieval finds nothing above the line.
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: [[0, 1, 0]] },
      chat: { content: 'should not be used' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk('33333333-3333-4333-8333-333333333333', 'Policy', 'some text');
    await store.upsert([{ ...chunk, embedding: [1, 0, 0] }]);
    const result = await answerWithModel(
      { question: 'unrelated', minScore: 0.5 },
      store,
      bundle.embedder,
      bundle.composer!,
    );
    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/could not find/i);
    expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(0);
  });

  it('is citation-bound: citations come from retrieved chunks, never model text', async () => {
    const modelAnswer =
      'According to [1], the refund window is thirty days. Source: made-up-doc.';
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: [[1, 0, 0]] },
      chat: { content: modelAnswer },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '44444444-4444-4444-8444-444444444444',
      'Real Policy',
      'Customers may return items within thirty days for a full refund.',
    );
    await store.upsert([{ ...chunk, embedding: [1, 0, 0] }]);

    let usage: unknown = 'unset';
    const result = await answerWithModel(
      { question: 'refund policy', minScore: 0.5, onUsage: (u) => (usage = u) },
      store,
      bundle.embedder,
      bundle.composer!,
    );

    // The model WAS called (evidence existed) and its text is the answer.
    expect(calls.filter((c) => c.url.endsWith('/chat/completions'))).toHaveLength(1);
    expect(result.answer).toBe(modelAnswer);
    // Citations reference ONLY the retrieved chunk — fabricated sources in
    // the model text cannot become citations.
    expect(result.citations).toHaveLength(1);
    expect(result.citations[0]?.chunkId).toBe(chunk.id);
    expect(result.citations[0]?.documentTitle).toBe('Real Policy');
    // Usage from the fake server is surfaced for observability.
    expect(usage).toBeUndefined(); // fake chat had no usage block
  });

  it('sends only retrieved evidence to the model (prompt carries the chunks)', async () => {
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: [[1, 0, 0]] },
      chat: { content: 'ok' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '55555555-5555-4555-8555-555555555555',
      'Policy',
      'REFUND-TOKEN-WINDOW thirty days',
    );
    await store.upsert([{ ...chunk, embedding: [1, 0, 0] }]);
    await answerWithModel(
      { question: 'refund', minScore: 0.5 },
      store,
      bundle.embedder,
      bundle.composer!,
    );
    const chatCall = calls.find((c) => c.url.endsWith('/chat/completions'));
    const messages = chatCall?.body['messages'] as Array<{ content: string }>;
    const userMessage = messages?.[1]?.content ?? '';
    expect(userMessage).toContain('REFUND-TOKEN-WINDOW');
  });

  it('falls back to the abstention text when the model returns empty', async () => {
    const { fetchImpl } = fakeFetch({
      embeddings: { vectors: [[1, 0, 0]] },
      chat: { content: '   ' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '66666666-6666-4666-8666-666666666666',
      'Policy',
      'refund text',
    );
    await store.upsert([{ ...chunk, embedding: [1, 0, 0] }]);
    const result = await answerWithModel(
      { question: 'refund', minScore: 0.5 },
      store,
      bundle.embedder,
      bundle.composer!,
    );
    expect(result.answer).toMatch(/could not find/i);
    expect(result.citations).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Deterministic default path stays intact through the seam
// ---------------------------------------------------------------------------

describe('default path unchanged through the seam', () => {
  it('selectProviders({}) yields the same answer as direct Phase 1 calls', async () => {
    const text =
      'The refund policy states that customers may return items within thirty days for a full refund.';
    const store = new InMemoryVectorStore();
    const chunk = makeChunk('77777777-7777-4777-8777-777777777777', 'Policy', text);
    const embedder = new LocalHashEmbeddingProvider();
    const [embedding] = await embedder.embed([text]);
    await store.upsert([{ ...chunk, embedding: embedding ?? [] }]);

    const direct = await answerWithCitations(
      { question: 'what is the refund policy', topK: 3 },
      store,
      embedder,
    );
    const viaSeam = await answerWithCitations(
      { question: 'what is the refund policy', topK: 3 },
      store,
      selectProviders({}).embedder,
    );
    expect(viaSeam).toEqual(direct);
  });

  it('chunking is untouched by the seam', () => {
    expect(chunkText('hello world')).toEqual(['hello world']);
  });
});