import { describe, expect, it } from 'vitest';
import {
  day,
  demoKnowledge,
  knowledgeBuilder,
} from '../../test/knowledge/answers';
import { codeText, codeUnit, conflictId, relate } from './relate';
import type { Correction } from './types';

/** Refunds of travel protection: 14 days in 2.2.0, 30 days in 2.3.0. */
function refunds() {
  const k = knowledgeBuilder();
  k.concept('Travel protection');
  k.version('TRV', '2.2.0', '2026-06-10', true);
  k.version('TRV', '2.3.0', '2026-08-10', true);
  const old = 'Travel protection is refunded within 14 days.';
  const now = 'Travel protection is refunded within 30 days.';
  const a = k.statement(
    k
      .issue({ key: 'TRV-55', summary: 'Refunds', fixVersions: ['2.2.0'] })
      .spec(old),
    old,
    {
      concepts: ['Travel protection'],
      behaviour: ['refund'],
      quantities: [{ value: 14, unit: 'day', text: '14 days' }],
    },
  );
  const b = k.statement(
    k
      .issue({
        key: 'TRV-70',
        summary: 'Longer refunds',
        fixVersions: ['2.3.0'],
      })
      .spec(now),
    now,
    {
      concepts: ['Travel protection'],
      behaviour: ['refunds'],
      quantities: [{ value: 30, unit: 'day', text: '30 days' }],
    },
  );
  return { k, a, b };
}

describe('supersession', () => {
  it('lets the newer current statement replace the older for now, keeping both', () => {
    const { k, a, b } = refunds();
    const knowledge = relate(k.build());
    expect(knowledge.supersededBy.get(a.id)).toEqual([b.id]);
    expect(knowledge.supersedes.get(b.id)).toEqual([a.id]);
    expect(knowledge.statements.has(a.id)).toBe(true);
    // Replaced, not in conflict.
    expect(knowledge.conflicts).toEqual([]);
  });

  it('needs a shared behaviour word or unit', () => {
    const k = knowledgeBuilder();
    k.concept('Travel protection');
    const one = 'Travel protection must cost 4% of the booking.';
    const two = 'Travel protection is offered at checkout.';
    k.statement(
      k.issue({ key: 'TRV-1', summary: 'Price' }, day('2026-01-01')).spec(one),
      one,
      {
        concepts: ['Travel protection'],
        behaviour: ['cost'],
      },
    );
    k.statement(
      k.issue({ key: 'TRV-2', summary: 'Offer' }, day('2026-02-01')).spec(two),
      two,
      {
        concepts: ['Travel protection'],
        behaviour: ['offer'],
      },
    );
    expect(relate(k.build()).supersededBy.size).toBe(0);
  });

  it('never comes from a plan or a comment', () => {
    const { k, a } = refunds();
    const planned = 'Travel protection is refunded within 60 days.';
    k.statement(
      k
        .issue(
          {
            key: 'TRV-90',
            summary: 'Even longer',
            status: { name: 'To Do', category: 'new' },
            resolution: null,
          },
          day('2026-10-01'),
        )
        .spec(planned),
      planned,
      {
        concepts: ['Travel protection'],
        behaviour: ['refund'],
        quantities: [{ value: 60, unit: 'day', text: '60 days' }],
      },
    );
    const knowledge = relate(k.build());
    expect(knowledge.supersededBy.get(a.id)).toHaveLength(1);
  });
});

describe('conflicts', () => {
  const knowledge = relate(demoKnowledge().build());

  it('finds a spec’s quantity against a constant in code, and a rollout against a flag guard', () => {
    expect(
      knowledge.conflicts.map((one) => [
        one.reason,
        one.state,
        one.a.kind,
        one.b.kind,
        one.conceptIds,
      ]),
    ).toEqual(
      expect.arrayContaining([
        [
          '14 days vs 30',
          'proposed',
          'statement',
          'code',
          ['concept:travel-protection'],
        ],
        [
          'rolled out according to Jira; still behind a flag in the code',
          'proposed',
          'statement',
          'code',
          ['concept:checkout'],
        ],
      ]),
    );
    expect(knowledge.conflicts).toHaveLength(2);
  });

  it('finds current statements that differ in polarity on the same behaviour', () => {
    const k = knowledgeBuilder();
    k.concept('Travel protection');
    const no = 'Travel protection sends no email.';
    const yes = 'Travel protection sends a policy email.';
    k.statement(k.issue({ key: 'TRV-1', summary: 'One' }).spec(no), no, {
      concepts: ['Travel protection'],
      behaviour: ['send'],
      positive: false,
    });
    k.statement(k.issue({ key: 'TRV-2', summary: 'Two' }).spec(yes), yes, {
      concepts: ['Travel protection'],
      behaviour: ['sends'],
    });
    const [conflict] = relate(k.build()).conflicts;
    expect(conflict.reason).toBe("one says it doesn't, the other that it does");
  });

  it('keys a conflict by both sides’ locators, whichever comes first', () => {
    const [one] = knowledge.conflicts;
    expect(one.id).toBe(conflictId(one.locators.a, one.locators.b));
    expect(one.id).toBe(conflictId(one.locators.b, one.locators.a));
    expect(one.locators.a).toEqual({
      itemId: expect.stringMatching(/^jira:/),
      locator: expect.any(String),
      text: expect.any(String),
    });
  });

  it('applies the user’s decisions, the latest winning, whichever way round they name the sides', () => {
    const k = demoKnowledge();
    const base = relate(k.build());
    const refund = base.conflicts.find(
      (one) => one.reason === '14 days vs 30',
    )!;
    const rollout = base.conflicts.find((one) =>
      one.reason.startsWith('rolled out'),
    )!;
    const decide = (
      id: string,
      at: number,
      body: Omit<Extract<Correction['body'], { kind: 'conflict' }>, 'kind'>,
    ) =>
      k.correct({
        id,
        at,
        by: 'acc-sofia',
        body: { kind: 'conflict', ...body },
      });
    decide('c1', 1, {
      a: refund.locators.a,
      b: refund.locators.b,
      decision: 'dismissed',
    });
    decide('c2', 2, {
      a: refund.locators.a,
      b: refund.locators.b,
      decision: 'confirmed',
    });
    decide('c3', 3, {
      a: rollout.locators.b,
      b: rollout.locators.a,
      decision: 'confirmed',
      right: 'a',
    });
    const after = relate(k.build());
    expect(after.conflicts.find((one) => one.id === refund.id)).toMatchObject({
      state: 'confirmed',
    });
    // The user named the code side first and said it's right: that is our b.
    expect(after.conflicts.find((one) => one.id === rollout.id)).toMatchObject({
      state: 'resolved',
      right: 'b',
    });
  });
});

describe('recorded answers', () => {
  it('come from answer corrections, in order', () => {
    const k = demoKnowledge();
    k.correct({
      id: 'r1',
      at: 5,
      by: 'acc-sofia',
      body: {
        kind: 'answer',
        question: 'Is travel protection sold in Canada?',
        text: 'Not in Canada until the insurer is licensed there.',
        concepts: ['concept:travel-protection'],
        source: 'Sofia confirmed in Teams, Nov 4',
        status: 'rejected',
      },
    });
    expect(relate(k.build()).recorded.map((one) => one.id)).toEqual([
      'recorded:r1',
    ]);
  });
});

describe('code in words', () => {
  it('says what code shows, and the unit a constant’s name gives', () => {
    const { set } = demoKnowledge().build();
    expect(set.code.map(codeText).sort()).toEqual([
      'REFUND_WINDOW_DAYS = 30',
      'behind flag checkout.newFlow',
      'brands = [visa, mastercard, amex]',
      'brands = [visa, mastercard, amex]',
      'brands = [visa, mastercard]',
      'calls sendPaymentReceipt()',
    ]);
    expect(
      ['REFUND_WINDOW_DAYS', 'timeoutMs', 'retrySeconds', 'brands'].map(
        codeUnit,
      ),
    ).toEqual(['day', 'ms', 's', '']);
  });
});
