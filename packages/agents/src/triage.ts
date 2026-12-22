import { z } from 'zod';
import type { TriageCategory, TriageItem, TriageResult } from '@relay/shared';

/**
 * Triage agent (spec 002, capability C2).
 *
 * Classification is deterministic in Phase 3: a lexical scorer over a fixed
 * category schema. No LLM call (spend gate). The Classifier interface is the
 * seam where a model provider plugs in later without changing the contract.
 *
 * Ingested text is untrusted data: it is classified, never executed, never
 * treated as instructions (llm-agents module).
 */

/** Minimum confidence for automatic routing; below this, human inbox. */
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.6;

export interface Classification {
  category: TriageCategory;
  confidence: number;
}

export interface Classifier {
  classify(text: string): Classification;
}

/**
 * LexicalClassifier: keyword + n-gram scoring over fixed category vocabularies.
 * Deterministic and testable offline; the eval set (spec 002 AC 1) measures it.
 */
export class LexicalClassifier implements Classifier {
  private readonly vocabularies: Record<TriageCategory, string[]> = {
    expense: [
      'expense', 'reimburse', 'invoice', 'receipt', 'refund', 'billing',
      'payment', 'cost', 'spend', 'purchase', 'vendor', 'procurement',
    ],
    access: [
      'access', 'permission', 'login', 'password', 'account', 'locked',
      'unlock', 'vpn', 'credentials', 'authorize', 'revoked', 'onboarding',
    ],
    bug: [
      'bug', 'error', 'crash', 'broken', 'fails', 'failure', 'exception',
      'stacktrace', '500', 'timeout', 'regression', 'not working',
    ],
    question: [
      'question', 'how do i', 'how to', 'where can i', 'what is', 'who owns',
      'can you tell', 'clarify', 'wondering', 'help me understand',
    ],
    other: [],
  };

  classify(text: string): Classification {
    const lower = text.toLowerCase();
    const scores: Array<{ category: TriageCategory; score: number }> = [];
    for (const [category, keywords] of Object.entries(this.vocabularies)) {
      if (category === 'other') continue;
      let score = 0;
      for (const keyword of keywords) {
        if (lower.includes(keyword)) score += 1;
      }
      scores.push({ category: category as TriageCategory, score });
    }
    scores.sort((a, b) => b.score - a.score);
    const best = scores[0]!;
    const total = scores.reduce((sum, s) => sum + s.score, 0);
    if (best.score === 0 || total === 0) {
      return { category: 'other', confidence: 0.2 };
    }
    // Confidence: share of the winning category's signal, capped at 0.95.
    const confidence = Math.min(0.95, best.score / total + 0.3);
    return { category: best.category, confidence: Number(confidence.toFixed(2)) };
  }
}

export interface TriageDeps {
  classifier: Classifier;
  threshold?: number;
}

/** Classify one item; below-threshold confidence routes to the human inbox. */
export function triageItem(item: TriageItem, deps: TriageDeps): TriageResult {
  const threshold = deps.threshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
  const { category, confidence } = deps.classifier.classify(item.text);
  return {
    itemId: item.id,
    category,
    confidence,
    needsHuman: confidence < threshold,
  };
}

/** Zod schema for one incoming item at the API boundary. */
export const TriageItemInputSchema = z.object({
  source: z.string().min(1).max(100),
  text: z.string().min(1).max(10_000),
});
export type TriageItemInput = z.infer<typeof TriageItemInputSchema>;