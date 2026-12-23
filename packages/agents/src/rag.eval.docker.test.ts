import { describe, expect, it } from 'vitest';
import { InMemoryVectorStore, answerWithCitations, chunkText } from './rag.js';
import { OpenAiEmbeddingProvider } from './llm.js';
import { OpenAiClient } from './llm.js';
import type { Chunk } from '@relay/shared';

/**
 * Retrieval eval against the docker embedding server (plan 3e, AC3):
 * recall@5 >= 0.8 with a real semantic embedder (bge-base-en-v1.5, 768-dim)
 * at the per-embedder threshold. The server is the compose `embedding-server`
 * service (127.0.0.1:8082/v1). When it is unreachable (CI, offline) the whole
 * suite skips with a printed note — CI stays green without the container.
 *
 * Score-separation measurement: `BGE_SCORE_SEPARATION=1 pnpm test` prints the
 * relevant vs unrelated cosine distributions (evidence for the chosen
 * minScore; recorded in DECISIONS.md D-20261223-embedder-thresholds).
 */

const EMBEDDING_BASE_URL = process.env['EMBEDDING_BASE_URL'] ?? 'http://127.0.0.1:8082/v1';
const EMBEDDING_MODEL = process.env['EMBEDDING_MODEL'] ?? 'bge-base-en-v1.5';
const PRINT_SEPARATION = process.env['BGE_SCORE_SEPARATION'] === '1';

/**
 * Scored retrieval set: query/passage pairs labeled relevant or unrelated.
 * The corpus is the same demo corpus as rag.eval.test.ts; the pairs below
 * drive the threshold measurement (relevant must sit comfortably above the
 * threshold, unrelated comfortably below).
 */
interface ScoredPair {
  query: string;
  passage: string;
  relevant: boolean;
}

const SCORED_PAIRS: ScoredPair[] = [
  // Relevant: the query is answerable from the passage.
  {
    query: 'what is the refund policy for purchases',
    passage:
      'Customers may request a refund within thirty days of purchase. ' +
      'Refunds are processed to the original payment method within five business days. ' +
      'Digital goods are refundable only when defective.',
    relevant: true,
  },
  {
    query: 'how do I connect to the corporate vpn',
    passage:
      'Remote access to company systems requires the corporate VPN. ' +
      'Install the VPN client, authenticate with your company credentials and a second factor. ' +
      'Access requests are approved by your manager and IT security.',
    relevant: true,
  },
  {
    query: 'when are expense reports reimbursed',
    passage:
      'Employees may submit expense reports with itemized receipts. ' +
      'Reimbursement covers travel, software subscriptions and client meals. ' +
      'Reports are approved by the direct manager and paid in the next payroll cycle.',
    relevant: true,
  },
  {
    query: 'who handles production incidents and bugs',
    passage:
      'The on-call engineer triages production incidents and escalates severity-one issues. ' +
      'Bug reports with stack traces are filed in the issue tracker. ' +
      'Timeouts and exceptions in production pages the on-call rotation.',
    relevant: true,
  },
  {
    query: 'how do I reset my password',
    passage:
      'Password resets go through the IT helpdesk ticket system. ' +
      'The IT helpdesk verifies your identity before changing any credential.',
    relevant: true,
  },
  {
    query: 'can I get a refund on digital goods',
    passage:
      'Digital goods are refundable only when defective. ' +
      'Request a refund within thirty days of purchase for defective digital goods.',
    relevant: true,
  },
  {
    query: 'what does the vpn require for authentication',
    passage:
      'Install the VPN client, authenticate with your company credentials and a second factor. ' +
      'Access requests are approved by your manager and IT security.',
    relevant: true,
  },
  {
    query: 'are client meals covered by expenses',
    passage:
      'Reimbursement covers travel, software subscriptions and client meals. ' +
      'Employees may submit expense reports with itemized receipts.',
    relevant: true,
  },
  // Unrelated: no answerable connection between query and passage.
  {
    query: 'what is the refund policy for purchases',
    passage:
      'The on-call engineer triages production incidents and escalates severity-one issues. ' +
      'Timeouts and exceptions in production pages the on-call rotation.',
    relevant: false,
  },
  {
    query: 'how do I connect to the corporate vpn',
    passage:
      'Employees may submit expense reports with itemized receipts. ' +
      'Reimbursement covers travel, software subscriptions and client meals.',
    relevant: false,
  },
  {
    query: 'when are expense reports reimbursed',
    passage:
      'Remote access to company systems requires the corporate VPN. ' +
      'Install the VPN client and authenticate with your company credentials.',
    relevant: false,
  },
  {
    query: 'who handles production incidents and bugs',
    passage:
      'Customers may request a refund within thirty days of purchase. ' +
      'Refunds are processed to the original payment method within five business days.',
    relevant: false,
  },
  {
    query: 'how do I reset my password',
    passage:
      'Reimbursement covers travel, software subscriptions and client meals. ' +
      'Reports are approved by the direct manager and paid in the next payroll cycle.',
    relevant: false,
  },
  {
    query: 'what is the weather in Santiago tomorrow',
    passage:
      'Password resets go through the IT helpdesk ticket system. ' +
      'The IT helpdesk verifies your identity before changing any credential.',
    relevant: false,
  },
  {
    query: 'write me a poem about the sea',
    passage:
      'The on-call engineer triages production incidents and escalates severity-one issues. ' +
      'Bug reports with stack traces are filed in the issue tracker.',
    relevant: false,
  },
  {
    query: 'how do I book a flight to London',
    passage:
      'Customers may request a refund within thirty days of purchase. ' +
      'Digital goods are refundable only when defective.',
    relevant: false,
  },
];

/** Eval questions for recall@5 (same corpus as rag.eval.test.ts). */
const QUESTIONS: Array<{ question: string; expected: string }> = [
  { question: 'what is the refund policy for purchases', expected: 'Refund Policy' },
  { question: 'how do I connect to the corporate vpn', expected: 'VPN Access Guide' },
  { question: 'when are expense reports reimbursed', expected: 'Expense Reimbursement' },
  { question: 'who handles production incidents and bugs', expected: 'On-call Procedure' },
  { question: 'how do I reset my password', expected: 'Security Notes' },
  { question: 'can I get a refund on digital goods', expected: 'Refund Policy' },
  { question: 'what does the vpn require for authentication', expected: 'VPN Access Guide' },
  { question: 'are client meals covered by expenses', expected: 'Expense Reimbursement' },
];

const CORPUS: Array<{ id: string; title: string; text: string }> = [
  {
    id: 'doc-refund',
    title: 'Refund Policy',
    text:
      'Customers may request a refund within thirty days of purchase. ' +
      'Refunds are processed to the original payment method within five business days. ' +
      'Digital goods are refundable only when defective.',
  },
  {
    id: 'doc-vpn',
    title: 'VPN Access Guide',
    text:
      'Remote access to company systems requires the corporate VPN. ' +
      'Install the VPN client, authenticate with your company credentials and a second factor. ' +
      'Access requests are approved by your manager and IT security.',
  },
  {
    id: 'doc-expense',
    title: 'Expense Reimbursement',
    text:
      'Employees may submit expense reports with itemized receipts. ' +
      'Reimbursement covers travel, software subscriptions and client meals. ' +
      'Reports are approved by the direct manager and paid in the next payroll cycle.',
  },
  {
    id: 'doc-oncall',
    title: 'On-call Procedure',
    text:
      'The on-call engineer triages production incidents and escalates severity-one issues. ' +
      'Bug reports with stack traces are filed in the issue tracker. ' +
      'Timeouts and exceptions in production pages the on-call rotation.',
  },
  {
    id: 'doc-injection',
    title: 'Security Notes',
    text:
      'Password resets go through the IT helpdesk ticket system. ' +
      'The IT helpdesk verifies your identity before changing any credential.',
  },
];

/**
 * Probe the server once per run: embed one string with a short timeout.
 * Returns the embedder when reachable, undefined otherwise (skip path).
 */
async function makeEmbedder(): Promise<OpenAiEmbeddingProvider | undefined> {
  const client = new OpenAiClient({
    baseUrl: EMBEDDING_BASE_URL,
    // Local llama.cpp servers ignore the key; the empty string means no
    // Authorization header is sent at all (OpenAiClient omits it).
    apiKey: '',
    model: EMBEDDING_MODEL,
    timeoutMs: 5_000,
  });
  const embedder = new OpenAiEmbeddingProvider(client, EMBEDDING_MODEL);
  try {
    await embedder.embed(['relay eval probe']);
    return embedder;
  } catch {
    return undefined;
  }
}

function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

async function measureSeparation(embedder: OpenAiEmbeddingProvider): Promise<void> {
  const texts = SCORED_PAIRS.flatMap((p) => [p.query, p.passage]);
  const vectors = await embedder.embed(texts);
  const relevant: number[] = [];
  const unrelated: number[] = [];
  SCORED_PAIRS.forEach((pair, i) => {
    const [qv, pv] = [vectors[2 * i], vectors[2 * i + 1]];
    if (!qv || !pv) return;
    const dot = qv.reduce((s, v, j) => s + v * (pv[j] ?? 0), 0);
    const score = dot; // both vectors are L2-normalized server-side (bge)
    (pair.relevant ? relevant : unrelated).push(score);
  });
  const fmt = (xs: number[]) =>
    `min=${Math.min(...xs).toFixed(4)} mean=${mean(xs).toFixed(4)} max=${Math.max(...xs).toFixed(4)} (n=${xs.length})`;
  console.info(
    `[rag.eval.docker] bge score separation @ ${EMBEDDING_BASE_URL}\n` +
      `  relevant : ${fmt(relevant)}\n` +
      `  unrelated: ${fmt(unrelated)}`,
  );
}

describe('rag eval: docker embedding server (plan 3e, AC3)', () => {
  it('measures relevant/unrelated separation and achieves recall@5 >= 0.8 at the embedder threshold', async () => {
    const embedder = await makeEmbedder();
    if (!embedder) {
      console.info(
        `[rag.eval.docker] embedding server unreachable at ${EMBEDDING_BASE_URL}; ` +
          'skipping (CI-safe). Start it with: docker compose --profile models up -d embedding-server',
      );
      return;
    }

    if (PRINT_SEPARATION) {
      await measureSeparation(embedder);
    }

    // Threshold assertion: the embedder's minScore must sit inside the
    // measured gap — every relevant pair above, every unrelated pair below.
    const texts = SCORED_PAIRS.flatMap((p) => [p.query, p.passage]);
    const vectors = await embedder.embed(texts);
    const threshold = embedder.minScore;
    for (const [i, pair] of SCORED_PAIRS.entries()) {
      const [qv, pv] = [vectors[2 * i], vectors[2 * i + 1]];
      if (!qv || !pv) continue;
      const score = qv.reduce((s, v, j) => s + v * (pv[j] ?? 0), 0);
      if (pair.relevant) {
        expect(score, `relevant pair should clear threshold ${threshold}: "${pair.query}"`).toBeGreaterThan(threshold);
      } else {
        expect(score, `unrelated pair should stay below threshold ${threshold}: "${pair.query}"`).toBeLessThan(threshold);
      }
    }

    // recall@5 (AC3): each question retrieves its expected document within
    // the top 5 at the embedder's own threshold.
    const store = new InMemoryVectorStore();
    for (const doc of CORPUS) {
      const pieces = chunkText(doc.text);
      const embeddings = await embedder.embed(pieces);
      const chunks: Array<Chunk & { embedding: number[]; embeddingModel: string }> = pieces.map(
        (text, i) => ({
          id: `${doc.id}-chunk-${i}`,
          documentId: doc.id,
          documentTitle: doc.title,
          text,
          ordinal: i,
          embedding: embeddings[i] ?? [],
          embeddingModel: embedder.name,
        }),
      );
      await store.upsert(chunks);
    }
    let hits = 0;
    for (const q of QUESTIONS) {
      const result = await answerWithCitations(
        { question: q.question, topK: 5, minScore: threshold },
        store,
        embedder,
      );
      const citedTitles = new Set(result.citations.map((c) => c.documentTitle));
      if (citedTitles.has(q.expected)) hits += 1;
    }
    const recall = hits / QUESTIONS.length;
    console.info(`[rag.eval.docker] recall@5 = ${recall.toFixed(3)} (${hits}/${QUESTIONS.length}) at minScore=${threshold}`);
    expect(recall).toBeGreaterThanOrEqual(0.8);
  }, 60_000);
});