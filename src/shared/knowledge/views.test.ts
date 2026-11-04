import { describe, expect, it } from 'vitest';
import {
  day,
  demoKnowledge,
  knowledgeBuilder,
} from '../../test/knowledge/answers';
import { conceptHistory, releaseHistory } from './history';
import { relate } from './relate';
import {
  conceptList,
  conceptPage,
  conflictList,
  discussed,
  evidenceDetail,
  passageSource,
} from './views';

const knowledge = relate(demoKnowledge().build());
const TP = 'concept:travel-protection';

describe('concepts', () => {
  it('lists them by name with counts by status, code and open conflicts', () => {
    const list = conceptList(knowledge);
    expect(list.map((one) => one.name)).toEqual([
      '3DS',
      'Checkout',
      'Payment receipt',
      'Travel protection',
    ]);
    expect(list.find((one) => one.id === TP)?.counts).toEqual({
      shipped: 3,
      pending: 0,
      planned: 1,
      rejected: 1,
      discussed: 0,
      does: 0,
      code: 2,
      conflicts: 1,
    });
    expect(
      conceptList(knowledge, { filter: '3-D' }).map((one) => one.id),
    ).toEqual(['concept:3ds']);
  });

  it('leaves rejected concepts out unless all are asked for', () => {
    const k = demoKnowledge();
    k.concept('Bundles', { state: 'rejected' });
    const withRejected = relate(k.build());
    expect(
      conceptList(withRejected).some((one) => one.name === 'Bundles'),
    ).toBe(false);
    expect(
      conceptList(withRejected, { all: true }).some(
        (one) => one.name === 'Bundles',
      ),
    ).toBe(true);
  });
});

describe('a concept’s page', () => {
  it('groups what holds now by shipped, pending and planned, newest first, with its code and conflicts', () => {
    const page = conceptPage(knowledge, TP)!;
    expect(
      page.now.map((group) => [
        group.status,
        group.statements.map((one) => one.sentence),
      ]),
    ).toEqual([
      [
        'shipped',
        // All three shipped in 2.2.0: the same time, so by id.
        [
          'The customer receives the payment receipt; no separate travel protection email.',
          'Travel protection must cost 4% of the booking.',
          'Travel protection is refunded within 14 days of purchase.',
        ],
      ],
      ['pending', []],
      [
        'planned',
        ['After purchase, the customer should receive a policy email.'],
      ],
    ]);
    expect(page.now[0].statements[0]).toMatchObject({
      status: 'shipped',
      source: {
        kind: 'issue',
        label: 'TRV-52 · Acceptance criteria',
        issueKey: 'TRV-52',
      },
      author: 'Sofia Reyes',
      release: { name: '2.2.0', date: '2026-06-10', released: true },
      supersededBy: null,
    });
    expect(page.code.map((one) => one.text)).toEqual([
      'REFUND_WINDOW_DAYS = 30',
      'calls sendPaymentReceipt()',
    ]);
    expect(page.conflicts.map((one) => one.reason)).toEqual(['14 days vs 30']);
    expect(conceptPage(knowledge, 'concept:nothing')).toBeNull();
  });

  it('lists what was discussed, newest first', () => {
    expect(
      discussed(knowledge, TP).map((one) => [
        one.n,
        one.source.label,
        one.source.commentId,
      ]),
    ).toEqual([[1, 'TRV-52 · Comment', '10012']]);
  });
});

describe('history', () => {
  it('groups a concept’s changes by release, newest first, with plans that moved', () => {
    const history = conceptHistory(knowledge, TP);
    expect(
      history.groups.map((group) => [
        group.label,
        group.changes.map((one) => [one.kind, one.text]),
      ]),
    ).toEqual([
      [
        '2.5.0',
        [
          ['moved', 'TRV-61: 2.4.0 → 2.5.0'],
          [
            'planned',
            'After purchase, the customer should receive a policy email.',
          ],
        ],
      ],
      [
        '2026-11',
        [
          ['added', 'REFUND_WINDOW_DAYS = 30'],
          ['added', 'calls sendPaymentReceipt()'],
        ],
      ],
      [
        '2.2.0',
        [
          [
            'added',
            'The customer receives the payment receipt; no separate travel protection email.',
          ],
          [
            'added',
            'Travel protection is refunded within 14 days of purchase.',
          ],
          ['added', 'Travel protection must cost 4% of the booking.'],
        ],
      ],
      [
        '2026-06',
        [
          [
            'rejected',
            'Travel protection will be added to every booking by default.',
          ],
        ],
      ],
    ]);
    expect(history.groups[0].changes[0]).toMatchObject({
      before: '2.4.0',
      source: { label: 'TRV-61 · Fix version' },
    });
  });

  it('shows a replaced statement as changed, with what it was', () => {
    const k = knowledgeBuilder();
    k.concept('Travel protection');
    k.version('TRV', '2.2.0', '2026-06-10', true);
    k.version('TRV', '2.3.0', '2026-08-10', true);
    const old = 'Travel protection is refunded within 14 days.';
    const now = 'Travel protection is refunded within 30 days.';
    k.statement(
      k
        .issue({ key: 'TRV-55', summary: 'Refunds', fixVersions: ['2.2.0'] })
        .spec(old),
      old,
      {
        concepts: ['Travel protection'],
        behaviour: ['refund'],
      },
    );
    k.statement(
      k
        .issue({ key: 'TRV-70', summary: 'Longer', fixVersions: ['2.3.0'] })
        .spec(now),
      now,
      {
        concepts: ['Travel protection'],
        behaviour: ['refund'],
      },
    );
    const related = relate(k.build());
    expect(
      conceptHistory(related, TP).groups.map((group) => [
        group.label,
        group.changes,
      ]),
    ).toEqual([
      [
        '2.3.0',
        [expect.objectContaining({ kind: 'changed', text: now, before: old })],
      ],
      ['2.2.0', [expect.objectContaining({ kind: 'added', text: old })]],
    ]);
    // Superseded statements leave the page's Now.
    expect(
      conceptPage(related, TP)!.now[0].statements.map((one) => one.sentence),
    ).toEqual([now]);
  });

  it('follows code across release tags: added, changed with what it was', () => {
    const history = conceptHistory(knowledge, 'concept:3ds');
    expect(
      history.groups.map((group) => [
        group.label,
        group.changes.map((one) => [one.kind, one.text, one.before]),
      ]),
    ).toEqual([
      [
        '2.3.2',
        [
          [
            'changed',
            'brands = [visa, mastercard, amex]',
            'brands = [visa, mastercard]',
          ],
          ['added', 'Amex cards must go through 3DS.', undefined],
        ],
      ],
      ['2.3.0', [['added', 'brands = [visa, mastercard]', undefined]]],
    ]);
  });

  it('marks code its file no longer holds as ended', () => {
    const k = knowledgeBuilder();
    k.concept('Checkout');
    k.version('PAY', '2.3.0', '2026-08-04', true);
    k.tag('relay-web', 'v2.3.0', 'a1', day('2026-08-04'));
    const guard = {
      repo: 'relay-web',
      path: 'src/checkout/Page.tsx',
      line: 3,
      symbol: 'Page',
      kind: 'guard' as const,
      detail: 'checkout.newFlow',
      concepts: ['Checkout'],
    };
    k.code({ ...guard, rev: 'v2.3.0' }, day('2026-08-04'));
    k.code(
      { ...guard, rev: 'HEAD', kind: 'call', detail: 'render' },
      day('2026-11-01'),
    );
    const changes = conceptHistory(
      relate(k.build()),
      'concept:checkout',
    ).groups.flatMap((group) =>
      group.changes.map((one) => [group.label, one.kind, one.text]),
    );
    expect(changes).toContainEqual([
      '2026-11',
      'ended',
      'behind flag checkout.newFlow',
    ]);
  });

  it('shows one release across concepts', () => {
    expect(
      releaseHistory(knowledge, 'PAY', 'v2.3.2').groups.map((group) => [
        group.label,
        group.changes.length,
      ]),
    ).toEqual([['2.3.2', 3]]);
    expect(releaseHistory(knowledge, 'PAY', '9.9.9')).toEqual({ groups: [] });
  });
});

describe('evidence', () => {
  it('opens a statement whole: its passage and span, conflicts and concepts', () => {
    const page = conceptPage(knowledge, TP)!;
    const refunds = page.now[0].statements.find(
      (one) => one.quantities.length && one.sentence.includes('refunded'),
    )!;
    const detail = evidenceDetail(knowledge, refunds.id)!;
    expect(detail.passage).toEqual({
      text: 'Travel protection is refunded within 14 days of purchase.',
      headingPath: ['Acceptance criteria'],
      span: [0, 57],
    });
    expect(detail.conflicts.map((one) => [one.reason, one.b.quote])).toEqual([
      ['14 days vs 30', 'REFUND_WINDOW_DAYS = 30'],
    ]);
    expect(detail.concepts).toEqual([{ id: TP, name: 'Travel protection' }]);
    expect(evidenceDetail(knowledge, page.code[0].id)).toMatchObject({
      statement: null,
      passage: null,
      code: { line: 1 },
    });
    expect(evidenceDetail(knowledge, 'statement:gone')).toBeNull();
  });

  it('lists conflicts, dismissed ones only with all', () => {
    const k = demoKnowledge();
    const [first] = relate(k.build()).conflicts;
    k.correct({
      id: 'c1',
      at: 1,
      by: 'me',
      body: { kind: 'conflict', ...first.locators, decision: 'dismissed' },
    });
    const related = relate(k.build());
    expect(conflictList(related)).toHaveLength(1);
    expect(conflictList(related, { all: true })).toHaveLength(2);
    expect(
      conflictList(related, { conceptId: 'concept:checkout' }).map(
        (one) => one.reason,
      ),
    ).toEqual([
      'rolled out according to Jira; still behind a flag in the code',
    ]);
  });
});

describe('sources', () => {
  it('names where a passage came from', () => {
    const at = (
      itemId: string,
      kind: 'spec' | 'commit' | 'doc',
      headingPath: string[] = [],
    ) =>
      passageSource({
        id: 'p',
        itemId,
        locator: 'x',
        kind,
        headingPath,
        text: '',
        author: null,
        writtenAt: 0,
        context: {},
      }).label;
    expect(at('jira:TRV-52', 'spec', ['Acceptance criteria'])).toBe(
      'TRV-52 · Acceptance criteria',
    );
    expect(at('jira:TRV-52', 'spec')).toBe('TRV-52 · Description');
    expect(at('git:relay-web@9c1d2e0f00', 'commit')).toBe(
      '9c1d2e0 · relay-web',
    );
    expect(at('git:relay-web#HEAD/docs/payments.md', 'doc', ['3DS'])).toBe(
      'payments.md · 3DS',
    );
  });
});
