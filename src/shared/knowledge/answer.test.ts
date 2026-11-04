import { describe, expect, it } from 'vitest';
import {
  bareKnowledge,
  demoKnowledge,
  hitsFor,
} from '../../test/knowledge/answers';
import type { Answer, QuestionReading } from './api';
import { answer, TEMPLATE_VERSION } from './answer';
import { readQuestion } from './question';
import { relate, type KnowledgeInput } from './relate';

const NOW = Date.parse('2026-11-04T10:00:00Z');

function ask(
  question: string,
  input: KnowledgeInput = demoKnowledge().build(),
  reading?: QuestionReading,
) {
  const read =
    reading ??
    readQuestion(question, { concepts: input.set.concepts, now: NOW });
  const words = [...read.words, ...read.concepts.map((one) => one.name)];
  return answer(question, read, relate(input), { hits: hitsFor(input, words) });
}

const leadOf = (one: Answer) => one.lead.map((sentence) => sentence.text);
const quotes = (one: Answer) =>
  Object.fromEntries(
    one.groups.map((group) => [
      group.group,
      group.items.map((item) => item.quote),
    ]),
  );

const BRANDS = 'Which brands use 3DS?';
const ROLLOUT =
  'Did we roll the new checkout out to all users, or is it still behind a flag?';
const EMAIL =
  'When we sell travel protection, does the client get an email or only the payment receipt?';
const WHY = 'Why did we choose a 14-day refund window for travel protection?';

describe('the plan’s examples (§2)', () => {
  it('answers which brands use 3DS from the code, the spec and what it was before', () => {
    const one = ask(BRANDS);
    expect(one.result).toBe('answered');
    expect(leadOf(one)).toEqual([
      'Visa, Mastercard and Amex.',
      'Spec: “Amex cards must go through 3DS.” (PAY-7, Done, in 2.3.2).',
      'Before 2.3.2: Visa and Mastercard.',
    ]);
    expect(one.lead.map((sentence) => sentence.cites)).toEqual([[1], [3], [2]]);
    expect(quotes(one)).toEqual({
      code: [
        'brands = [visa, mastercard, amex]',
        'brands = [visa, mastercard]',
      ],
      // The statement first, then passages that only mention 3DS.
      spec: [
        'Amex cards must go through 3DS.',
        'PAY-7 send Amex through 3DS',
        'Amex through 3DS',
      ],
    });
    expect(one.groups[0].items[0]).toMatchObject({
      status: 'does',
      source: {
        kind: 'code',
        label: 'payments.yaml:4',
        path: 'config/payments.yaml',
        line: 4,
      },
      highlight: [[0, 6]],
    });
    expect(one.timeline).toEqual([
      { label: '2.3.0', text: 'brands = [visa, mastercard]', cites: [2] },
      { label: 'Now', text: 'brands = [visa, mastercard, amex]', cites: [1] },
    ]);
  });

  it('says the rollout conflicts: done in Jira, still behind a flag in the code', () => {
    const one = ask(ROLLOUT);
    expect(one.result).toBe('conflicting');
    expect(leadOf(one)).toEqual([
      'Spec: “The new checkout is rolled out to 100% of users.” (PAY-38, Done, in 2.3.2).',
      'Code: behind flag checkout.newFlow (CheckoutPage.tsx:12).',
      'Rolled out according to Jira; still behind a flag in the code.',
      "The flag's live value isn't visible to Relay.",
      'Planned: “The checkout.newFlow flag must be removed from CheckoutPage.” (PAY-40, To Do).',
    ]);
    expect(one.conflicts).toHaveLength(1);
    expect(one.conflicts[0]).toMatchObject({
      state: 'proposed',
      a: {
        n: 2,
        kind: 'statement',
        source: { label: 'PAY-38 · Acceptance criteria', issueKey: 'PAY-38' },
      },
      b: { n: 1, kind: 'code', quote: 'behind flag checkout.newFlow' },
    });
  });

  it('answers the travel protection email with what ships today and the planned change', () => {
    const one = ask(EMAIL);
    expect(one.result).toBe('answered');
    expect(one.reading).toEqual({
      kind: 'does',
      concepts: [
        { id: 'concept:payment-receipt', name: 'Payment receipt' },
        { id: 'concept:travel-protection', name: 'Travel protection' },
      ],
      words: ['sell', 'client', 'email'],
    });
    expect(leadOf(one)).toEqual([
      'Today: “The customer receives the payment receipt; no separate travel protection email.” (TRV-52, Done, in 2.2.0).',
      'Code: calls sendPaymentReceipt() (TravelProtectionService.ts:3).',
      'Planned: “After purchase, the customer should receive a policy email.” (TRV-61, To Do, in 2.5.0).',
    ]);
    const groups = quotes(one);
    expect(groups.planned[0]).toBe(
      'After purchase, the customer should receive a policy email.',
    );
    expect(groups.discussed).toContain(
      'The insurer requires a policy email for travel protection. Follow-up in TRV-61.',
    );
    // A conflict elsewhere on the concept isn't this question's.
    expect(one.conflicts).toEqual([]);
  });

  it('says there is no evidence, what was searched and what came closest', () => {
    const one = ask(EMAIL, bareKnowledge().build());
    expect(one.result).toBe('no-evidence');
    expect(one.lead).toEqual([]);
    expect(one.groups).toEqual([]);
    expect(one.searched).toEqual({
      projects: ['PAY', 'TRV'],
      issues: 2,
      repos: [{ name: 'relay-api', rev: 'HEAD' }],
      passages: 2,
    });
    expect(
      one.closest.map((cited) => [cited.n, cited.quote, cited.source.label]),
    ).toEqual([[1, 'Travel protection pricing', 'TRV-50 · Summary']]);
  });

  it('labels a why question as needing an agent, with the closest evidence', () => {
    const one = ask(WHY);
    expect(one.result).toBe('evidence-only');
    expect(one.lead).toEqual([]);
    expect(one.needsAgent).toEqual(expect.any(String));
    expect(quotes(one).spec[0]).toBe(
      'Travel protection is refunded within 14 days of purchase.',
    );
  });

  it('gives each the same answer, byte for byte, as the golden file', async () => {
    const all = [BRANDS, ROLLOUT, EMAIL, WHY].map((question) => ask(question));
    all.push(ask(EMAIL, bareKnowledge().build()));
    await expect(JSON.stringify(all, null, 2) + '\n').toMatchFileSnapshot(
      '../../test/knowledge/answers.golden.json',
    );
  });
});

describe('an answer', () => {
  it('is the same whatever order the knowledge came in', () => {
    const input = demoKnowledge().build();
    const reversed: KnowledgeInput = {
      ...input,
      items: [...input.items].reverse(),
      files: [...(input.files ?? [])].reverse(),
    };
    for (const question of [BRANDS, ROLLOUT, EMAIL]) {
      expect(ask(question, reversed)).toEqual(ask(question, input));
    }
  });

  it('keeps its id while the evidence is the same, and changes it when the evidence or a template does', () => {
    const first = ask(EMAIL);
    expect(ask(EMAIL).id).toBe(first.id);
    // The same evidence for another wording is the same answer.
    expect(
      ask(
        'When we sell travel protection, does the client get an email, or only the payment receipt',
      ).id,
    ).toBe(first.id);
    expect(ask(BRANDS).id).not.toBe(first.id);
    expect(first.id).toMatch(/^answer:/);
    expect(TEMPLATE_VERSION).toBe(2);
  });

  it('follows an edited reading instead of the text', () => {
    const reading: QuestionReading = {
      kind: 'which',
      concepts: [{ id: 'concept:3ds', name: '3DS' }],
      words: ['brand'],
    };
    const one = ask('anything at all', demoKnowledge().build(), reading);
    expect(one.reading).toBe(reading);
    expect(leadOf(one)[0]).toBe('Visa, Mastercard and Amex.');
  });

  it('answers as of a release with what was true then', () => {
    const one = ask('Which brands used 3DS in 2.3.0?');
    expect(one.reading.asOf).toBe('2.3.0');
    expect(leadOf(one)[0]).toBe('Visa and Mastercard.');
    expect(quotes(one).spec).toBeUndefined();
  });

  it('is answered once the user dismisses the conflict, with a new id', () => {
    const k = demoKnowledge();
    const before = ask(ROLLOUT, k.build());
    const [conflict] = before.conflicts;
    k.correct({
      id: 'c1',
      at: 1,
      by: 'acc-sofia',
      body: {
        kind: 'conflict',
        a: conflict.locators!.a,
        b: conflict.locators!.b,
        decision: 'dismissed',
      },
    });
    const after = ask(ROLLOUT, k.build());
    expect(after.result).toBe('answered');
    expect(after.id).not.toBe(before.id);
  });

  it('answers from a recorded answer when nothing else does', () => {
    const k = bareKnowledge();
    k.concept('Travel protection');
    k.correct({
      id: 'r1',
      at: Date.parse('2026-11-04T09:00:00Z'),
      by: 'acc-sofia',
      body: {
        kind: 'answer',
        question: EMAIL,
        text: 'Only the payment receipt; the insurer sends the policy itself.',
        concepts: ['concept:travel-protection'],
        source: 'Sofia confirmed in Teams, Nov 4',
        status: 'shipped',
      },
    });
    const one = ask(EMAIL, k.build());
    expect(one.result).toBe('answered');
    expect(leadOf(one)).toEqual([
      'Recorded: “Only the payment receipt; the insurer sends the policy itself.” (Sofia confirmed in Teams, Nov 4).',
    ]);
    expect(one.groups.map((group) => group.group)).toEqual([
      'spec',
      'recorded',
    ]);
  });

  it('leads with specs and decisions for a should question', () => {
    const one = ask(
      'Should the customer get a policy email for travel protection?',
    );
    expect(one.reading.kind).toBe('should');
    expect(one.groups.map((group) => group.group).slice(0, 2)).toEqual([
      'spec',
      'code',
    ]);
  });
});
