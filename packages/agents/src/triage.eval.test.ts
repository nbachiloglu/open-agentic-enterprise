import { describe, expect, it } from 'vitest';
import { LexicalClassifier, triageItem } from './triage.js';
import type { TriageItem } from '@relay/shared';

/**
 * Triage eval set (spec 002 AC 1): ≥ 20 labeled items; the classifier's
 * accuracy on the set must be ≥ 0.8. Items are written to look like real
 * back-office traffic (tickets/emails), not keyword lists.
 */
const EVAL_SET: Array<{ text: string; expected: string }> = [
  { text: 'Please reimburse my travel invoice from last week, receipt attached.', expected: 'expense' },
  { text: 'I need a refund for the duplicate billing charge on my card.', expected: 'expense' },
  { text: 'The vendor payment failed, can you check the procurement cost?', expected: 'expense' },
  { text: 'Can I get a receipt for the software purchase last month?', expected: 'expense' },
  { text: 'Expense report for the conference is overdue, please advise on spend limits.', expected: 'expense' },
  { text: 'My account is locked, I cannot log in to the VPN this morning.', expected: 'access' },
  { text: 'Please grant me access to the staging database, my credentials were revoked.', expected: 'access' },
  { text: 'I forgot my password and need to unlock my account before onboarding calls.', expected: 'access' },
  { text: 'The login page throws an error when I authorize with SSO.', expected: 'access' },
  { text: 'Requesting permission to approve expenses for my team.', expected: 'access' },
  { text: 'The app crashes with a 500 error when I upload a file.', expected: 'bug' },
  { text: 'Dashboard is broken, it fails to load with a timeout exception.', expected: 'bug' },
  { text: 'Regression: the export button stopped working after the last release.', expected: 'bug' },
  { text: 'There is a stacktrace in the logs, the worker keeps failing.', expected: 'bug' },
  { text: 'The mobile view is not working, it shows a blank screen error.', expected: 'bug' },
  { text: 'How do I submit a timesheet in the portal?', expected: 'question' },
  { text: 'Where can I find the onboarding guide for new hires?', expected: 'question' },
  { text: 'What is the policy on remote work days?', expected: 'question' },
  { text: 'Who owns the release process for the billing service?', expected: 'question' },
  { text: 'Can you tell me how to reset my router for the office VPN?', expected: 'question' },
  { text: 'I am writing to say hello and share some news about the team.', expected: 'other' },
  { text: 'The office coffee machine is out of pods again.', expected: 'other' },
];

describe('triage eval set (spec 002 AC 1)', () => {
  it('classifies the eval set with accuracy >= 0.8', () => {
    const classifier = new LexicalClassifier();
    let correct = 0;
    const misses: string[] = [];
    for (const item of EVAL_SET) {
      const { category } = classifier.classify(item.text);
      if (category === item.expected) {
        correct += 1;
      } else {
        misses.push(`"${item.text.slice(0, 40)}..." -> ${category} (expected ${item.expected})`);
      }
    }
    const accuracy = correct / EVAL_SET.length;
    expect(accuracy, `misses: ${misses.join('; ')}`).toBeGreaterThanOrEqual(0.8);
  });

  it('eval set has at least 20 labeled items', () => {
    expect(EVAL_SET.length).toBeGreaterThanOrEqual(20);
  });
});

describe('triage routing (spec 002 AC 2/3)', () => {
  const classifier = new LexicalClassifier();

  it('routes a low-confidence item to the human inbox', () => {
    const item: TriageItem = {
      id: '11111111-1111-4111-8111-111111111111',
      source: 'email',
      text: 'Hi team, just wanted to check in and see how things are going.',
    };
    const result = triageItem(item, { classifier, threshold: 0.6 });
    expect(result.needsHuman).toBe(true);
    expect(result.category).toBe('other');
  });

  it('auto-routes a high-confidence item without the inbox', () => {
    const item: TriageItem = {
      id: '22222222-2222-4222-8222-222222222222',
      source: 'ticket',
      text: 'Please reimburse my invoice and refund the duplicate billing payment.',
    };
    const result = triageItem(item, { classifier, threshold: 0.6 });
    expect(result.needsHuman).toBe(false);
    expect(result.category).toBe('expense');
  });
});