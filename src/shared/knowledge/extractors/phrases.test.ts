import { describe, expect, it } from 'vitest';
import {
  FIXTURE_ITEMS,
  doc,
  h,
  issue,
  p,
  ul,
} from '../../../test/knowledge/fixture';
import { conceptKey } from '../concepts';
import type { ItemOf, SourceItem } from '../types';
import { PHRASE_EXTRACTOR } from './phrases';

const names = (item: SourceItem) =>
  (PHRASE_EXTRACTOR.extract(item).candidates ?? []).map((c) => c.name);

const BASE_COMMIT = FIXTURE_ITEMS.find(
  (item): item is ItemOf<'git.commit'> => item.kind === 'git.commit',
)!;

const commit = (subject: string): ItemOf<'git.commit'> => ({
  ...BASE_COMMIT,
  content: { ...BASE_COMMIT.content, subject },
});

const RECEIPT = issue({
  key: 'TRV-52',
  summary: 'Sell travel protection at checkout',
  description: doc(
    p('Offer travel protection as an add-on when booking.'),
    h('Acceptance criteria'),
    ul(
      'The customer receives the payment receipt; no separate travel protection email.',
      'Travel protection must cost 4% of the booking.',
    ),
  ),
});

const POLICY_EMAIL = issue({
  key: 'TRV-61',
  summary: 'Policy email after travel protection purchase',
  description: doc(
    p(
      'The insurer requires a policy email once travel protection is bought, as agreed on TRV-52.',
    ),
    h('Acceptance criteria'),
    ul(
      'After purchase, the customer receives the policy email within 5 minutes.',
      'The policy email links the insurer’s terms: https://insurer.example/terms',
    ),
  ),
});

const CHALLENGE = issue({
  key: 'PAY-12',
  summary: '3DS challenge times out on mobile',
  description: doc(
    p(
      'When the issuer shows the 3DS challenge, the redirect back to checkout fails after 20 seconds.',
    ),
    p(
      'Customers on Safari see an empty page; the payment stays pending. See https://acme.atlassian.net/browse/PAY-9 and PAY-11.',
    ),
    h('Acceptance criteria'),
    ul(
      'The 3DS challenge timeout is 60 seconds.',
      'After a timeout, the customer returns to the payment page with an error.',
    ),
  ),
});

const REFUNDS = issue({
  key: 'TRV-55',
  summary: 'Refunds for travel protection',
  description: doc(
    p(
      'A customer can cancel travel protection and get a full refund within 14 days of purchase.',
    ),
    p(
      'The refund goes back to the original payment method. Finance needs the refund report every Monday.',
    ),
  ),
});

const EU = issue({
  key: 'PAY-30',
  summary: 'EU cards always go through 3DS',
  description: doc(
    p(
      'Strong customer authentication applies to EU cards: every EU card payment is sent to 3DS, whatever the amount.',
    ),
  ),
});

const ISSUES = [RECEIPT, POLICY_EMAIL, CHALLENGE, REFUNDS, EU];

describe('PHRASE_EXTRACTOR', () => {
  it('names itself and reads issues and commits', () => {
    expect(PHRASE_EXTRACTOR.id).toBe('knowledge.phrases');
    expect(PHRASE_EXTRACTOR.version).toBe(1);
    expect(PHRASE_EXTRACTOR.kinds).toEqual(['jira.issue', 'git.commit']);
    const other = FIXTURE_ITEMS.find((item) => item.kind === 'jira.comment')!;
    expect(PHRASE_EXTRACTOR.extract(other)).toEqual({});
  });

  it('proposes the travel protection phrases of the payment receipt issue', () => {
    expect(names(RECEIPT)).toEqual([
      'travel protection',
      'checkout',
      'booking',
      'travel protection email',
    ]);
  });

  it('proposes the policy email, without keys, links or numbers', () => {
    const got = names(POLICY_EMAIL);
    expect(got).toContain('policy email');
    expect(got).toContain('travel protection');
    expect(got.join(' ')).not.toMatch(/TRV|trv|http|example|\d/);
  });

  it('proposes the 3DS challenge and keeps the acronym', () => {
    const got = names(CHALLENGE);
    expect(got[0]).toBe('3DS challenge');
    expect(got).not.toContain('seconds');
    expect(got).not.toContain('second');
    expect(got.join(' ')).not.toMatch(/PAY|atlassian|\d{2}/);
  });

  it('folds a plural into its singular: refunds and refund are one', () => {
    const got = names(REFUNDS);
    expect(got).toContain('refund');
    expect(got).toContain('travel protection');
    expect(got).not.toContain('refunds');
  });

  it('keeps acronyms in capitals and the rest in lower case', () => {
    const got = names(EU);
    expect(got).toContain('EU card');
    expect(got).toContain('3DS');
    expect(got).toContain('strong customer authentication');
  });

  it('proposes only short noun-phrase-like names', () => {
    for (const item of ISSUES) {
      const got = PHRASE_EXTRACTOR.extract(item).candidates ?? [];
      expect(got.length).toBeGreaterThan(0);
      expect(got.length).toBeLessThanOrEqual(5);
      const keys = got.map((c) => conceptKey(c.name));
      expect(new Set(keys).size).toBe(keys.length);
      for (const candidate of got) {
        expect(candidate.origin).toBe('phrase');
        expect(candidate.path).toBeUndefined();
        const words = candidate.name.split(' ');
        expect(words.length).toBeGreaterThanOrEqual(1);
        expect(words.length).toBeLessThanOrEqual(3);
        for (const edge of [words[0], words.at(-1)!]) {
          expect(edge).not.toMatch(
            /^(the|a|of|to|and|with|after|send|sends|sent|receive|receives|fails|shows|separate|acceptance)$/i,
          );
        }
        expect(candidate.name).not.toMatch(/^\d+$|[A-Z]+-\d+|https?:/);
      }
    }
  });

  it('gives the same candidates, in the same order, every time', () => {
    const first = ISSUES.map(names);
    const again = [...ISSUES].reverse().map(names).reverse();
    expect(again).toEqual(first);
    expect(names(structuredClone(CHALLENGE))).toEqual(first[2]);
  });

  it('reads an issue with no description from its summary, keeping an identifier’s case', () => {
    expect(
      names(
        issue({ key: 'PAY-40', summary: 'Remove the newFlow checkout flag' }),
      ),
    ).toEqual(['newFlow checkout flag']);
  });
});

describe('PHRASE_EXTRACTOR on commits', () => {
  it('proposes a conventional commit’s scope first', () => {
    expect(
      names(commit('feat(checkout): PAY-7 send Amex through 3DS')),
    ).toEqual(['checkout', 'Amex', '3DS']);
  });

  it('splits scopes and spells an acronym scope in capitals', () => {
    const got = names(
      commit('fix(3ds,payments/redirect): retry the challenge redirect'),
    );
    expect(got.slice(0, 2)).toEqual(['3DS', 'payments redirect']);
    expect(got).toContain('challenge redirect');
  });

  it('leaves housekeeping scopes, verbs and versions out', () => {
    expect(names(commit('chore(deps): bump vite to 6.1.2'))).toEqual(['vite']);
  });

  it('drops issue keys, in brackets or not', () => {
    const got = names(
      commit('[TRV-61] Add travel protection policy email template'),
    );
    expect(got[0]).toBe('travel protection');
    expect(got.join(' ')).not.toMatch(/TRV|trv|61/);
  });

  it('proposes nothing for a merge', () => {
    expect(names(commit('Merge pull request #12 from acme/3ds-retry'))).toEqual(
      [],
    );
  });
});
