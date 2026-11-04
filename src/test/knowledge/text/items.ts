// Realistic source items for the text extractors: the plan's §2 examples
// (travel protection, 3DS, refunds) as Jira would hold them, with a merge
// commit and an ADR, plus what must not become a statement (questions,
// greetings, code, links).

import { FIXTURE_PEOPLE, comment, issue } from '../fixture';
import type { ItemOf, SourceItem } from '../../../shared/knowledge/types';
import {
  code,
  decisions,
  doc,
  h,
  lines,
  ol,
  p,
  panel,
  quote,
  table,
  ul,
} from './adf';

const day = (iso: string) => Date.parse(`${iso}T09:00:00Z`);

export const TRV_52 = issue({
  key: 'TRV-52',
  summary: 'Sell travel protection at checkout',
  components: ['Travel protection'],
  labels: ['payment-receipt'],
  fixVersions: ['2.2.0'],
  description: doc(
    p('Offer travel protection as an add-on when booking.'),
    h('Acceptance criteria'),
    ul(
      'The customer receives the payment receipt; no separate travel protection email.',
      'Travel protection must cost 4% of the booking.',
    ),
    h('Out of scope'),
    ul('Sending the policy email to the insurer.'),
  ),
});

export const TRV_52_COMMENT = comment(
  'TRV-52',
  '10012',
  doc(
    p('The insurer requires a policy email. Follow-up in TRV-61.'),
    p('Decision: we keep the payment receipt only until 2.5.0.'),
  ),
);

export const TRV_61 = issue(
  {
    key: 'TRV-61',
    summary: 'Send the travel protection policy email',
    components: ['Travel protection'],
    labels: ['policy-email'],
    status: { name: 'To Do', category: 'new' },
    resolution: null,
    fixVersions: ['2.5.0'],
    description: doc(
      h('Acceptance criteria'),
      ul('After purchase, the customer should receive a policy email.'),
      lines(
        'Given a booking with travel protection',
        'When the payment succeeds',
        'Then the customer receives the policy email within 5 minutes',
      ),
      p('Should we send the policy email from the insurer’s domain?'),
    ),
  },
  day('2026-10-02'),
);

export const TRV_55 = issue(
  {
    key: 'TRV-55',
    summary: 'Refund travel protection',
    components: ['Travel protection'],
    labels: ['refund'],
    status: { name: 'In Progress', category: 'indeterminate' },
    resolution: null,
    fixVersions: ['2.5.0'],
    description: doc(
      h('Rules'),
      ol('Refunds are issued within 14 days.', [
        'Partial cancellations',
        'Cancelled bookings are refunded in full.',
        'Changed bookings are refunded €20 less.',
      ]),
    ),
  },
  day('2026-10-04'),
);

export const PAY_1 = issue({
  key: 'PAY-1',
  summary: 'Checkout',
  issueType: 'Epic',
  status: { name: 'In Progress', category: 'indeterminate' },
  resolution: null,
});

export const PAY_7 = issue(
  {
    key: 'PAY-7',
    summary: 'Amex through 3DS',
    labels: ['3DS', 'Amex'],
    epicKey: 'PAY-1',
    fixVersions: ['2.3.2'],
    description: doc(
      h('Acceptance criteria'),
      ul('Amex cards must go through 3DS.'),
      table(['Brand', '3DS'], ['Visa', 'required'], ['Amex', 'required']),
      panel(p('Retry the 3DS challenge at most twice.')),
      code("if (brand === 'amex') { requireThreeDs(); }"),
      h('Out of scope'),
      ul('Showing the 3DS logo on the receipt.'),
    ),
  },
  day('2026-10-06'),
);

/** Nothing here says what the product does. */
export const PAY_7_CHATTER = comment(
  'PAY-7',
  '10020',
  doc(
    p('Hi Liam, thanks for the quick fix!'),
    p('See https://wiki.example.com/payments/must-send-3ds for details.'),
    p("const amex = { must: true, send: '3ds' };"),
    p('Can we drop Amex 3DS for small amounts?'),
  ),
  FIXTURE_PEOPLE.LIAM,
);

/** A Jira decision block and a quote, in a comment. */
export const PAY_7_DECISION = comment(
  'PAY-7',
  '10021',
  doc(
    decisions('Amex goes through 3DS from 2.3.2'),
    quote(p('Amex will require 3DS for every card.')),
  ),
);

const version = (
  project: string,
  name: string,
  releaseDate: string,
  released: boolean,
): ItemOf<'jira.version'> => ({
  id: `jira:version/${project}/${name}`,
  source: 'jira',
  kind: 'jira.version',
  occurredAt: day('2026-01-01'),
  author: null,
  content: { project, name, releaseDate, released },
});

export const MERGE: ItemOf<'git.commit'> = {
  id: 'git:relay-web@4f00d12',
  source: 'git',
  kind: 'git.commit',
  occurredAt: day('2026-10-05'),
  author: FIXTURE_PEOPLE.ANA,
  content: {
    repo: 'relay-web',
    sha: '4f00d12',
    parents: ['9c1d2e0', 'a1b2c3d'],
    subject: 'Merge pull request #12 from ana/amex-3ds',
    body: [
      'Send Amex cards through 3DS',
      '',
      'Amex payments now require a 3DS challenge before',
      'the booking is confirmed.',
      '',
      'Signed-off-by: Ana Pop <ana@acme.example>',
      'Co-authored-by: Liam Chen <liam@acme.example>',
    ].join('\n'),
    mainline: true,
    firstTag: null,
    files: [{ path: 'config/payments.yaml', change: 'M' }],
  },
};

export const ADR_TEXT = `---
status: accepted
---
# 7. Payment receipt only for travel protection

## Context

Customers were confused by two emails
after buying travel protection.

## Decision

We send the payment receipt and no separate travel protection email.

\`\`\`ts
sendPolicyEmail(); // must never run
\`\`\`

## Consequences

- The policy must be linked from the payment receipt.
  - Refunds are issued within 14 days.
- [x] Remove the travel protection email template.

<!-- reviewed by
the payments team -->
`;

export const ADR: ItemOf<'git.file'> = {
  id: 'git:relay-web#HEAD/docs/adr/0007-payment-receipt-only.md',
  source: 'git',
  kind: 'git.file',
  occurredAt: day('2026-06-08'),
  author: null,
  content: {
    repo: 'relay-web',
    rev: 'HEAD',
    path: 'docs/adr/0007-payment-receipt-only.md',
    blob: 'ad07',
    text: ADR_TEXT,
  },
};

/** The examples in one log, with the versions their status is decided from. */
export const TEXT_ITEMS: SourceItem[] = [
  TRV_52,
  TRV_52_COMMENT,
  TRV_61,
  TRV_55,
  PAY_1,
  PAY_7,
  PAY_7_CHATTER,
  PAY_7_DECISION,
  version('TRV', '2.2.0', '2026-06-10', true),
  version('TRV', '2.5.0', '2026-12-01', false),
  version('PAY', '2.3.2', '2026-10-06', true),
  MERGE,
  ADR,
];
