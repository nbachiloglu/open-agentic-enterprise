/**
 * Demo dataset seeder (spec 005 AC 3).
 *
 * Uploads a small company corpus through the real document pipeline
 * (POST /documents) and ingests triage items through the real triage
 * endpoint (POST /triage/items), so the running product has content to
 * explore. Requires the stack to be up (docker compose + pnpm dev).
 *
 * Usage: npx tsx apps/api/scripts/seed-demo.ts [baseUrl]
 */

const BASE = process.argv[2] ?? 'http://localhost:3000';

interface DemoDoc {
  title: string;
  text: string;
}

const CORPUS: DemoDoc[] = [
  {
    title: 'Refund Policy',
    text:
      'Customers may request a refund within thirty days of purchase. ' +
      'Refunds are processed to the original payment method within five business days. ' +
      'Digital goods are refundable only when defective.',
  },
  {
    title: 'VPN Access Guide',
    text:
      'Remote access to company systems requires the corporate VPN. ' +
      'Install the VPN client, authenticate with your company credentials and a second factor. ' +
      'Access requests are approved by your manager and IT security.',
  },
  {
    title: 'Expense Reimbursement',
    text:
      'Employees may submit expense reports with itemized receipts. ' +
      'Reimbursement covers travel, software subscriptions and client meals. ' +
      'Reports are approved by the direct manager and paid in the next payroll cycle.',
  },
  {
    title: 'On-call Procedure',
    text:
      'The on-call engineer triages production incidents and escalates severity-one issues. ' +
      'Bug reports with stack traces are filed in the issue tracker. ' +
      'Timeouts and exceptions in production pages the on-call rotation.',
  },
  {
    title: 'Security Notes',
    text:
      'Password resets go through the IT helpdesk ticket system. ' +
      'Security notes are reviewed quarterly by the IT security team. ' +
      'Report suspicious emails to the security team immediately.',
  },
];

const TRIAGE_ITEMS = [
  { source: 'email', text: 'I need a refund for my purchase from last week, the invoice was 42.' },
  { source: 'slack', text: 'My VPN access was revoked after the onboarding change, how do I get it back?' },
  { source: 'email', text: 'The dashboard throws a 500 error and the stacktrace shows a timeout.' },
  { source: 'slack', text: 'How do I submit an expense report for client meals?' },
  { source: 'email', text: 'Hello, I hope you are having a wonderful day!' },
];

async function login(): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@relay.dev', password: 'demo' }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function main(): Promise<void> {
  const token = await login();
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };

  for (const doc of CORPUS) {
    const res = await fetch(`${BASE}/api/documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify(doc),
    });
    if (!res.ok) throw new Error(`upload failed for "${doc.title}": ${res.status}`);
    const body = (await res.json()) as { documentId: string; chunkCount: number };
    console.log(`uploaded "${doc.title}" -> ${body.chunkCount} chunks`);
  }

  for (const item of TRIAGE_ITEMS) {
    const res = await fetch(`${BASE}/api/triage/items`, {
      method: 'POST',
      headers,
      body: JSON.stringify(item),
    });
    if (!res.ok) throw new Error(`triage ingest failed: ${res.status}`);
    const body = (await res.json()) as { category: string; confidence: number; needsHuman: boolean };
    console.log(`triaged [${item.source}] -> ${body.category} @ ${body.confidence}${body.needsHuman ? ' (inbox)' : ''}`);
  }

  console.log('demo dataset seeded');
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});