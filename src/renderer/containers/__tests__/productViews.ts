// Product knowledge as its queries return it, for the Product page's tests:
// the demo's examples (docs/plans/product-knowledge.md §2) as views.

import type {
  Answer,
  Cited,
  ConceptCounts,
  ConceptPage,
  ConceptSummary,
  ConflictView,
  EvidenceDetail,
  KnowledgeStatus,
  StatementView,
} from '../../../shared/knowledge/api';

const AT = Date.parse('2026-10-06T12:00:00Z');

const counts = (more: Partial<ConceptCounts> = {}): ConceptCounts => ({
  shipped: 0,
  pending: 0,
  planned: 0,
  rejected: 0,
  discussed: 0,
  does: 0,
  code: 0,
  conflicts: 0,
  ...more,
});

export function concept(
  id: string,
  name: string,
  more: Partial<ConceptSummary> = {},
): ConceptSummary {
  return {
    id: `concept:${id}`,
    name,
    aliases: [],
    parents: [],
    state: 'accepted',
    origins: ['component'],
    counts: counts(),
    changedAt: null,
    ...more,
  };
}

export const CONCEPTS: ConceptSummary[] = [
  concept('checkout', 'Checkout', { counts: counts({ shipped: 4 }) }),
  concept('cards', 'Cards', { parents: ['concept:checkout'] }),
  concept('3ds', '3DS', {
    aliases: ['3-D Secure', '3DS2'],
    parents: ['concept:cards'],
    counts: counts({ shipped: 3, pending: 1, code: 2, conflicts: 1 }),
    changedAt: AT,
  }),
  concept('travel-protection', 'Travel protection', {
    counts: counts({ shipped: 6, planned: 2, discussed: 3, rejected: 1 }),
  }),
  concept('amex', 'Amex', { state: 'proposed', origins: ['phrase'] }),
  concept('wallets', 'Wallets', { state: 'proposed', origins: ['label'] }),
];

export function cited(n: number, more: Partial<Cited> = {}): Cited {
  return {
    n,
    kind: 'statement',
    id: `statement:${n}`,
    status: 'shipped',
    quote: 'Amex cards must go through 3DS',
    highlight: [[23, 26]],
    source: {
      kind: 'issue',
      label: 'PAY-7 · Acceptance criteria',
      issueKey: 'PAY-7',
    },
    author: 'Sofia Reyes',
    at: AT,
    release: { name: '2.3.2', date: '2026-10-06', released: true },
    ...more,
  };
}

const SEARCHED: Answer['searched'] = {
  projects: ['PAY', 'TRV'],
  issues: 1240,
  repos: [{ name: 'relay-web', rev: 'HEAD' }],
  passages: 3812,
};

/** Which brands use 3DS? → Answered. */
export const BRANDS: Answer = {
  id: 'a7f3a91c',
  question: 'Which brands use 3DS?',
  reading: {
    kind: 'which',
    concepts: [{ id: 'concept:3ds', name: '3DS' }],
    words: ['brands'],
  },
  result: 'answered',
  lead: [
    { text: 'Visa, Mastercard and Amex.', cites: [1, 2] },
    { text: 'Code and spec agree.', cites: [] },
  ],
  groups: [
    {
      group: 'code',
      items: [
        cited(1, {
          kind: 'code',
          id: 'code:brands',
          status: 'does',
          quote: 'brands: [visa, mastercard, amex]',
          highlight: [[0, 6]],
          source: {
            kind: 'code',
            label: 'config/payments.yaml',
            repo: 'relay-web',
            sha: '9c1d2e0',
            path: 'config/payments.yaml',
            line: 4,
          },
        }),
      ],
    },
    { group: 'spec', items: [cited(2)] },
  ],
  timeline: [
    { label: 'Before 2.3.2', text: 'Visa and Mastercard', cites: [3] },
  ],
  conflicts: [],
  searched: SEARCHED,
  closest: [],
};

/** Did we roll the new checkout out to all users? → Conflicting. */
export const ROLLOUT: Answer = {
  id: 'c0ffee12',
  question:
    'Did we roll the new checkout out to all users, or is it still behind a flag?',
  reading: {
    kind: 'does',
    concepts: [{ id: 'concept:checkout', name: 'Checkout' }],
    words: ['flag', 'roll out'],
  },
  result: 'conflicting',
  lead: [
    {
      text: 'Rolled out according to Jira; still behind a flag in the code.',
      cites: [1, 3],
    },
  ],
  groups: [
    {
      group: 'spec',
      items: [
        cited(1, {
          quote: 'Roll out new checkout to 100%',
          source: { kind: 'issue', label: 'PAY-38', issueKey: 'PAY-38' },
        }),
      ],
    },
    {
      group: 'planned',
      items: [
        cited(2, {
          status: 'planned',
          quote: 'Remove the newFlow flag',
          source: { kind: 'issue', label: 'PAY-40', issueKey: 'PAY-40' },
          release: null,
        }),
      ],
    },
  ],
  timeline: [],
  conflicts: [
    {
      id: 'conflict:rollout',
      state: 'proposed',
      reason: 'rolled out; still behind a flag',
      a: cited(1, { quote: 'Roll out new checkout to 100%' }),
      b: cited(3, {
        kind: 'code',
        status: 'does',
        quote: "flags.isOn('checkout.newFlow')",
      }),
      conceptIds: ['concept:checkout'],
    },
  ],
  searched: SEARCHED,
  closest: [],
};

/** Travel protection: an email, or only the receipt? → Answered, change planned. */
export const TRAVEL: Answer = {
  id: 'b0b0cafe',
  question:
    'When we sell travel protection, does the client get an email or only the payment receipt?',
  reading: {
    kind: 'does',
    concepts: [{ id: 'concept:travel-protection', name: 'Travel protection' }],
    words: ['email', 'receipt'],
  },
  result: 'answered',
  lead: [{ text: 'Today: only the payment receipt.', cites: [1, 2] }],
  groups: [
    {
      group: 'spec',
      items: [
        cited(1, {
          quote:
            'The customer receives the payment receipt; no separate travel protection email',
          highlight: [[26, 41]],
          source: {
            kind: 'issue',
            label: 'TRV-52 · Acceptance criteria',
            issueKey: 'TRV-52',
          },
          release: { name: '2.2.0', date: '2026-06-10', released: true },
        }),
      ],
    },
    {
      group: 'planned',
      items: [
        cited(3, {
          status: 'planned',
          quote: 'Send a policy email after purchase',
          source: { kind: 'issue', label: 'TRV-61', issueKey: 'TRV-61' },
          release: { name: '2.5.0', date: null, released: false },
        }),
      ],
    },
  ],
  timeline: [],
  conflicts: [],
  searched: SEARCHED,
  closest: [],
};

/** Nothing written down → No evidence, with what was searched. */
export const NOTHING: Answer = {
  id: 'deadbeef',
  question: 'Does travel protection send a policy email?',
  reading: {
    kind: 'does',
    concepts: [{ id: 'concept:travel-protection', name: 'Travel protection' }],
    words: ['email'],
  },
  result: 'no-evidence',
  lead: [],
  groups: [],
  timeline: [],
  conflicts: [],
  searched: SEARCHED,
  closest: [
    cited(1, {
      kind: 'passage',
      id: 'passage:trv-50',
      status: 'discussed',
      quote: 'Travel protection pricing',
      highlight: [],
      source: { kind: 'issue', label: 'TRV-50', issueKey: 'TRV-50' },
    }),
  ],
};

export function statement(
  id: string,
  sentence: string,
  more: Partial<StatementView> = {},
): StatementView {
  return {
    id,
    sentence,
    status: 'shipped',
    modality: 'must',
    positive: true,
    quantities: [],
    kind: 'behaviour',
    conceptIds: ['concept:3ds'],
    source: { kind: 'issue', label: 'PAY-4', issueKey: 'PAY-4' },
    author: 'Ana Pop',
    at: AT,
    release: { name: '2.3.0', date: '2026-09-18', released: true },
    supersededBy: null,
    ...more,
  };
}

export const THREEDS_PAGE: ConceptPage = {
  concept: { ...CONCEPTS[2], paths: ['relay-web:src/checkout/threeds/**'] },
  now: [
    {
      status: 'shipped',
      statements: [
        statement('statement:v2', 'EU card payments use 3DS v2.'),
        statement('statement:timeout', 'The bank page times out after 20 s.'),
      ],
    },
    {
      status: 'pending',
      statements: [
        statement(
          'statement:retry',
          'On a timeout the redirect is retried once.',
          {
            status: 'pending',
            source: { kind: 'issue', label: 'PAY-12', issueKey: 'PAY-12' },
            release: { name: '2.4.0', date: null, released: false },
          },
        ),
      ],
    },
    { status: 'planned', statements: [] },
  ],
  code: [
    {
      id: 'code:timeout',
      kind: 'value',
      text: 'REDIRECT_TIMEOUT_MS = 20000',
      repo: 'relay-web',
      rev: 'HEAD',
      path: 'src/checkout/threeds/redirect.ts',
      line: 12,
      symbol: 'REDIRECT_TIMEOUT_MS',
      conceptIds: ['concept:3ds'],
      source: {
        kind: 'code',
        label: 'redirect.ts:12',
        repo: 'relay-web',
        sha: 'b72a910',
        path: 'src/checkout/threeds/redirect.ts',
        line: 12,
      },
    },
  ],
  conflicts: [],
};

export const TIMEOUT_EVIDENCE: EvidenceDetail = {
  statement: THREEDS_PAGE.now[0].statements[1],
  code: null,
  passage: {
    text: 'Use 3DS v2 for EU cards. The bank page times out after 20 s. Retry later.',
    headingPath: ['Acceptance criteria', '2'],
    span: [25, 60],
  },
  supersedes: [
    statement('statement:old-timeout', 'The bank page times out after 30 s.', {
      release: { name: '2.1.0', date: '2026-03-04', released: true },
      supersededBy: 'statement:timeout',
    }),
  ],
  supersededBy: null,
  conflicts: [],
  concepts: [{ id: 'concept:3ds', name: '3DS' }],
};

export const REFUND_CONFLICT: ConflictView = {
  id: 'conflict:refund',
  state: 'proposed',
  reason: '14 days vs 30',
  a: cited(1, {
    quote: 'Refunds are possible within 14 days',
    source: { kind: 'issue', label: 'TRV-55', issueKey: 'TRV-55' },
    locator: {
      itemId: 'jira:TRV-55',
      locator: 'description/p2',
      text: 'Refunds are possible within 14 days',
    },
  }),
  b: cited(2, {
    kind: 'code',
    status: 'does',
    quote: 'REFUND_WINDOW_DAYS = 30',
    source: { kind: 'code', label: 'refunds.ts:8', repo: 'relay-web' },
    locator: {
      itemId: 'git:relay-web@HEAD:src/refunds.ts',
      locator: 'refunds.ts:8',
      text: 'REFUND_WINDOW_DAYS = 30',
    },
  }),
  conceptIds: ['concept:travel-protection'],
};

export const INDEXED: KnowledgeStatus = {
  phase: 'idle',
  label: null,
  done: 0,
  total: 0,
  lastRunAt: AT,
  counts: { concepts: 42, passages: 3812, statements: 120, code: 30 },
  error: null,
};
