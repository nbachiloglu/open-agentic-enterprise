import { describe, expect, it } from 'vitest';
import {
  EmbeddingDimensionError,
  OpenAiClient,
  OpenAiEmbeddingProvider,
  derivePricingMarker,
  probeEmbedder,
  readLlmConfig,
  selectProviders,
  type FetchLike,
} from './llm.js';
import {
  EMBEDDING_DIMENSIONS,
  LocalHashEmbeddingProvider,
  type EmbeddingProvider,
} from './embeddings.js';
import { InMemoryVectorStore, answerWithCitations, answerWithModel, chunkText } from './rag.js';
import type { Chunk } from '@relay/shared';

/**
 * Provider seam tests (roadmap Step 4). Every model call goes through an
 * injected fake fetch — tests NEVER hit a real server (PROJECT.md).
 */

interface FakeCall {
  url: string;
  body: Record<string, unknown>;
  /** Authorization header sent with the request (undefined = none). */
  authorization?: string;
}

/** Build a fake fetch that answers embeddings/chat from canned responses. */
function fakeFetch(responses: {
  embeddings?: { vectors: number[][]; usage?: { prompt_tokens: number } };
  chat?: { content: string; usage?: Record<string, unknown> };
}): { fetchImpl: FetchLike; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const headers = init?.headers as Record<string, string> | undefined;
    calls.push({ url, body, ...(headers?.['authorization'] ? { authorization: headers['authorization'] } : {}) });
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

/**
 * Fake vectors at the shared dimension: the per-call length validation in
 * OpenAiEmbeddingProvider requires every fake vector to be 768-dim, exactly
 * like a real server. `orthogonalTo` builds a vector orthogonal to the
 * stored one (cosine 0) for the minScore boundary test.
 */
function fakeVec(index = 0, dim = EMBEDDING_DIMENSIONS): number[] {
  const vec = new Array<number>(dim).fill(0);
  vec[index % dim] = 1;
  return vec;
}

/** Vector orthogonal to fakeVec(0): all weight on a different axis. */
function orthogonalVec(dim = EMBEDDING_DIMENSIONS): number[] {
  const vec = new Array<number>(dim).fill(0);
  vec[1] = 1;
  return vec;
}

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
      embeddings: { vectors: [fakeVec(0), fakeVec(1)], usage: { prompt_tokens: 7 } },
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
    expect(result.vectors).toEqual([fakeVec(0), fakeVec(1)]);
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

  it('chat sends max_tokens in the request body when a cap is configured', async () => {
    // Review finding F3: the run budget's maxTokens must reach the wire as
    // max_tokens so a provider caps completions, not just the run loop.
    const { fetchImpl, calls } = fakeFetch({ chat: { content: 'ok' } });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      maxTokens: 512,
      fetchImpl,
    });
    await client.chat([{ role: 'user', content: 'q' }]);
    expect(calls[0]?.body['max_tokens']).toBe(512);
  });

  it('chat omits max_tokens when no cap is configured', async () => {
    const { fetchImpl, calls } = fakeFetch({ chat: { content: 'ok' } });
    const client = new OpenAiClient({
      baseUrl: 'http://fake-server/v1',
      apiKey: 'sk-fake',
      model: 'test-model',
      fetchImpl,
    });
    await client.chat([{ role: 'user', content: 'q' }]);
    expect(calls[0]?.body).not.toHaveProperty('max_tokens');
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
// Pricing marker (plan 3f / AC6): 'none' vs 'reported'
// ---------------------------------------------------------------------------

describe('derivePricingMarker (plan 3f)', () => {
  it('is "none" when no usage was reported (local/docker: zero cost is structural)', () => {
    expect(derivePricingMarker(undefined)).toBe('none');
  });

  it('is "reported" when the provider reported usage', () => {
    expect(derivePricingMarker({ totalTokens: 42 })).toBe('reported');
  });
});

describe('pricing marker through the model-backed path', () => {
  it('marks "reported" when the fake server sends usage, "none" when it does not', async () => {
    const chunk = makeChunk(
      '66666666-6666-4666-8666-666666666666',
      'Policy',
      'REFUND-TOKEN-WINDOW thirty days',
    );

    // Server reports usage -> marker 'reported'.
    const withUsage = fakeFetch({
      embeddings: { vectors: [fakeVec(0)] },
      chat: { content: 'ok', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
    });
    const bundleReported = selectProviders(OPENAI_ENV, withUsage.fetchImpl);
    const storeReported = new InMemoryVectorStore();
    await storeReported.upsert([
      { ...chunk, embedding: fakeVec(0), embeddingModel: bundleReported.embedder.name },
    ]);
    const markers: string[] = [];
    await answerWithModel(
      {
        question: 'refund',
        minScore: 0.5,
        onUsage: (u) => markers.push(derivePricingMarker(u)),
      },
      storeReported,
      bundleReported.embedder,
      bundleReported.composer!,
    );

    // Server reports no usage -> marker 'none' (usage is undefined).
    const withoutUsage = fakeFetch({
      embeddings: { vectors: [fakeVec(0)] },
      chat: { content: 'ok' },
    });
    const bundleNone = selectProviders(OPENAI_ENV, withoutUsage.fetchImpl);
    const storeNone = new InMemoryVectorStore();
    await storeNone.upsert([
      { ...chunk, embedding: fakeVec(0), embeddingModel: bundleNone.embedder.name },
    ]);
    await answerWithModel(
      {
        question: 'refund',
        minScore: 0.5,
        onUsage: (u) => markers.push(derivePricingMarker(u)),
      },
      storeNone,
      bundleNone.embedder,
      bundleNone.composer!,
    );

    expect(markers).toEqual(['reported', 'none']);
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
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: fakeVectors(1) },
      chat: { content: 'should not be used' },
    });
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
      embeddings: { vectors: [orthogonalVec()] },
      chat: { content: 'should not be used' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk('33333333-3333-4333-8333-333333333333', 'Policy', 'some text');
    await store.upsert([{ ...chunk, embedding: fakeVec(0), embeddingModel: bundle.embedder.name }]);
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
      embeddings: { vectors: [fakeVec(0)] },
      chat: { content: modelAnswer },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '44444444-4444-4444-8444-444444444444',
      'Real Policy',
      'Customers may return items within thirty days for a full refund.',
    );
    await store.upsert([{ ...chunk, embedding: fakeVec(0), embeddingModel: bundle.embedder.name }]);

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
      embeddings: { vectors: [fakeVec(0)] },
      chat: { content: 'ok' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '55555555-5555-4555-8555-555555555555',
      'Policy',
      'REFUND-TOKEN-WINDOW thirty days',
    );
    await store.upsert([{ ...chunk, embedding: fakeVec(0), embeddingModel: bundle.embedder.name }]);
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
      embeddings: { vectors: [fakeVec(0)] },
      chat: { content: '   ' },
    });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    const store = new InMemoryVectorStore();
    const chunk = makeChunk(
      '66666666-6666-4666-8666-666666666666',
      'Policy',
      'refund text',
    );
    await store.upsert([{ ...chunk, embedding: fakeVec(0), embeddingModel: bundle.embedder.name }]);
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
    await store.upsert([{ ...chunk, embedding: embedding ?? [], embeddingModel: embedder.name }]);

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

// ---------------------------------------------------------------------------
// Three-mode provider layer (ADR 0004, plan steps 3b–3c, tests (i)–(vii))
// ---------------------------------------------------------------------------

/** 768-dim fake vectors: one-hot-ish so cosine scores are predictable. */
function fakeVectors(count: number, dim = EMBEDDING_DIMENSIONS): number[][] {
  return Array.from({ length: count }, (_, i) => {
    const vec = new Array<number>(dim).fill(0);
    vec[i % dim] = 1;
    return vec;
  });
}

describe('three-mode provider layer (ADR 0004)', () => {
  // (i) chat and embeddings reach different URLs
  it('chat and embeddings reach different URLs when EMBEDDING_BASE_URL is set', async () => {
    const { fetchImpl, calls } = fakeFetch({
      embeddings: { vectors: fakeVectors(1) },
      chat: { content: 'ok' },
    });
    const bundle = selectProviders(
      {
        ...OPENAI_ENV,
        EMBEDDING_BASE_URL: 'http://embed-server/v1',
        EMBEDDING_API_KEY: 'emb-key',
      },
      fetchImpl,
    );
    await bundle.embedder.embed(['hello']);
    await bundle.composer!.compose({ question: 'q', evidence: [] });
    const embedCall = calls.find((c) => c.url.endsWith('/embeddings'));
    const chatCall = calls.find((c) => c.url.endsWith('/chat/completions'));
    expect(embedCall?.url).toBe('http://embed-server/v1/embeddings');
    expect(chatCall?.url).toBe('http://fake-server/v1/chat/completions');
  });

  // (ii) EMBEDDING_BASE_URL falls back to OPENAI_BASE_URL
  it('EMBEDDING_BASE_URL falls back to OPENAI_BASE_URL when unset', async () => {
    const cfg = readLlmConfig(OPENAI_ENV);
    expect(cfg.embeddingBaseUrl).toBe('http://fake-server/v1');
    expect(cfg.separateEmbeddingEndpoint).toBe(false);
    const { fetchImpl, calls } = fakeFetch({ embeddings: { vectors: fakeVectors(1) } });
    const bundle = selectProviders(OPENAI_ENV, fetchImpl);
    await bundle.embedder.embed(['hello']);
    expect(calls[0]?.url).toBe('http://fake-server/v1/embeddings');
  });

  // (iii) key fallback rules (Authorization header recorded)
  it('reuses the chat key for embeddings only when the endpoint is the same', async () => {
    // Same endpoint (EMBEDDING_BASE_URL unset): the chat key is reused.
    const sameEndpoint = fakeFetch({ embeddings: { vectors: fakeVectors(1) } });
    await selectProviders(OPENAI_ENV, sameEndpoint.fetchImpl).embedder.embed(['hello']);
    expect(sameEndpoint.calls[0]?.authorization).toBe('Bearer sk-fake');

    // Different endpoint, no embedding key: the chat key must NOT be sent.
    const otherHost = fakeFetch({ embeddings: { vectors: fakeVectors(1) } });
    await selectProviders(
      { ...OPENAI_ENV, EMBEDDING_BASE_URL: 'http://embed-server/v1' },
      otherHost.fetchImpl,
    ).embedder.embed(['hello']);
    expect(otherHost.calls[0]?.authorization).not.toBe('Bearer sk-fake');

    // Different endpoint with an explicit embedding key: that key is sent.
    const withKey = fakeFetch({ embeddings: { vectors: fakeVectors(1) } });
    await selectProviders(
      { ...OPENAI_ENV, EMBEDDING_BASE_URL: 'http://embed-server/v1', EMBEDDING_API_KEY: 'emb-key' },
      withKey.fetchImpl,
    ).embedder.embed(['hello']);
    expect(withKey.calls[0]?.authorization).toBe('Bearer emb-key');
  });

  // (iv) hash provider at 768 dims, L2-normalized
  it('the hash provider produces 768-dim L2-normalized vectors', async () => {
    const embedder = new LocalHashEmbeddingProvider();
    expect(embedder.dimensions).toBe(EMBEDDING_DIMENSIONS);
    const [vec] = await embedder.embed(['the refund policy states that customers may return items']);
    expect(vec).toHaveLength(EMBEDDING_DIMENSIONS);
    const norm = Math.sqrt((vec ?? []).reduce((s, v) => s + v * v, 0));
    expect(norm).toBeCloseTo(1, 10);
  });

  // (v) startup probe with a wrong-size embedder fails with the named error
  it('probeEmbedder throws EmbeddingDimensionError naming model/expected/actual', async () => {
    const wrongSize: EmbeddingProvider = {
      name: 'openai:wrong-model',
      dimensions: 256,
      minScore: 0.45,
      embed: async () => [new Array<number>(256).fill(0.1)],
    };
    const err = await probeEmbedder(wrongSize).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EmbeddingDimensionError);
    const dimensionError = err as EmbeddingDimensionError;
    expect(dimensionError.model).toBe('openai:wrong-model');
    expect(dimensionError.expected).toBe(EMBEDDING_DIMENSIONS);
    expect(dimensionError.actual).toBe(256);
    expect(dimensionError.message).toContain('openai:wrong-model');
    expect(dimensionError.message).toContain('256');
    expect(dimensionError.message).toContain('768');
  });

  // (vi) unreachable server -> API starts, endpoints return 503
  it('probeEmbedder reports unavailable for an unreachable server (API still boots)', async () => {
    const unreachable: FetchLike = async () => {
      throw new Error('fetch failed: ECONNREFUSED');
    };
    const bundle = selectProviders(OPENAI_ENV, unreachable);
    const result = await probeEmbedder(bundle.embedder);
    expect(result.status).toBe('unavailable');
    expect(result.reason).toMatch(/fetch failed/);
    // The controller's 503 contract (documents.module.ts): when the probe is
    // unavailable, upload/ask throw ServiceUnavailableException('AI service
    // unavailable') — asserted here via the same probe outcome.
  });

  // (vii) retrieval ignores chunks with a different embedding_model
  it('retrieval ignores chunks whose embedding_model differs from the active embedder', async () => {
    const embedder = new LocalHashEmbeddingProvider();
    const store = new InMemoryVectorStore();
    const text = 'REFUND-TOKEN-WINDOW the refund policy allows returns within thirty days';
    const chunk: Chunk = {
      id: '88888888-8888-4888-8888-888888888888',
      documentId: 'doc-1',
      documentTitle: 'Policy',
      text,
      ordinal: 0,
    };
    const [embedding] = await embedder.embed([text]);
    // Same text, same vector, but stored under a DIFFERENT embedder name:
    // retrieval must ignore it (embedding-space guard, ADR 0004).
    await store.upsert([
      { ...chunk, embedding: embedding ?? [], embeddingModel: 'openai:some-other-model' },
    ]);
    const result = await answerWithCitations(
      { question: 'what is the refund policy', topK: 3, minScore: 0.1 },
      store,
      embedder,
    );
    expect(result.citations).toEqual([]);
    expect(result.answer).toMatch(/could not find/i);
  });
});