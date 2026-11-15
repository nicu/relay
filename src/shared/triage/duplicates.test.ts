import { describe, expect, it } from 'vitest';
import {
  queryTerms,
  similarIssues,
  symptomsOf,
  withMeaning,
  type DuplicateRecord,
  type Neighbour,
} from './duplicates';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-14T12:00:00Z');

const record = (
  key: string,
  over: Partial<DuplicateRecord> = {},
): DuplicateRecord => ({
  key,
  projectKey: 'EXPE',
  summary: key,
  status: { name: 'To Do', category: 'new' },
  createdAt: NOW - 30 * DAY,
  components: [],
  labels: [],
  ...over,
});

const neighbour = (
  key: string,
  summary: string,
  description: string,
  score: number,
  over: Partial<DuplicateRecord> = {},
): Neighbour => ({
  issue: record(key, { summary, ...over }),
  text: { summary, description },
  score,
});

/** Ten My-account issues: every one says "account", one also says "invoice pdf". */
function myAccount(): Neighbour[] {
  const others = Array.from({ length: 9 }, (_, i) =>
    neighbour(
      `EXPE-${100 + i}`,
      `My account page ${['avatar', 'address', 'email', 'phone', 'language', 'currency', 'newsletter', 'password', 'orders'][i]} issue`,
      'On the my account page something is off.',
      -8 + i * 0.2,
    ),
  );
  return [
    ...others,
    neighbour(
      'EXPE-200',
      'Invoice PDF download fails in my account',
      'Clicking Download invoice on /my-account/invoices returns HTTP 500.',
      -6,
    ),
  ];
}

describe('similar issues', () => {
  const issue = record('EXPE-300', {
    summary: 'My account invoice PDF is broken',
  });
  const text = {
    summary: 'My account invoice PDF is broken',
    description:
      'Download invoice on /my-account/invoices gives HTTP 500 since Monday.',
  };

  it('weighs nothing for the words of the area, so the same page alone isn’t enough', () => {
    const found = similarIssues({
      issue,
      text,
      neighbours: myAccount(),
      now: NOW,
    });
    // Nine say "my account": none is shown for it.
    expect(found.map((one) => one.issue.key)).toEqual(['EXPE-200']);
    expect(found[0].words).toEqual(expect.arrayContaining(['invoice', 'pdf']));
    expect(found[0].words).not.toContain('account');
  });

  it('says what both state exactly: the path, the status code', () => {
    const [found] = similarIssues({
      issue,
      text,
      neighbours: myAccount(),
      now: NOW,
    });
    expect(found.symptoms).toEqual(
      expect.arrayContaining(['/my-account/invoices', 'HTTP 500']),
    );
    expect(found.reasons[0]).toBe('Both state /my-account/invoices');
  });

  it('leaves out issues already linked and itself', () => {
    const neighbours = [
      ...myAccount(),
      neighbour('EXPE-300', text.summary, text.description, -20),
    ];
    expect(
      similarIssues({
        issue,
        text,
        neighbours,
        linked: new Set(['EXPE-200']),
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('finds one in another project, which counts against it (REP)', () => {
    const elsewhere = (projectKey: string) =>
      similarIssues({
        issue,
        text,
        neighbours: [
          ...myAccount().filter((one) => one.issue.key !== 'EXPE-200'),
          neighbour(
            'APP-1',
            'Invoice PDF download fails in my account',
            'Clicking Download invoice on /my-account/invoices returns HTTP 500.',
            -6,
            { projectKey },
          ),
        ],
        now: NOW,
      })[0];
    const other = elsewhere('APP');
    expect(other.issue.key).toBe('APP-1');
    expect(other.score).toBeLessThan(elsewhere('EXPE').score);
  });

  it('counts against different components (REP)', () => {
    const neighbours = myAccount().map((one) =>
      one.issue.key === 'EXPE-200'
        ? { ...one, issue: { ...one.issue, components: ['Checkout'] } }
        : one,
    );
    const mine = { ...issue, components: ['Account'] };
    const apart = similarIssues({ issue: mine, text, neighbours, now: NOW });
    const together = similarIssues({
      issue: mine,
      text,
      neighbours: neighbours.map((one) =>
        one.issue.key === 'EXPE-200'
          ? { ...one, issue: { ...one.issue, components: ['Account'] } }
          : one,
      ),
      now: NOW,
    });
    expect(together[0].score).toBeGreaterThan(apart[0]?.score ?? 0);
    expect(together[0].reasons).toContain('Same component (Account)');
  });

  it('shows no sibling of a series: their shared title words are others’ too', () => {
    const title = (verb: string) =>
      `[FEATURE] Storefront UI – ${verb} Customer Payment Method`;
    const body = 'Description: the functionality supports the member.';
    const series = ['Update', 'Delete', 'List'].map((verb, i) =>
      neighbour(`PAY-77${i + 2}`, title(verb), body, -9 + i * 0.1),
    );
    expect(
      similarIssues({
        issue: record('PAY-771', { projectKey: 'PAY' }),
        text: { summary: title('Add'), description: body },
        neighbours: series.map((one) => ({
          ...one,
          issue: { ...one.issue, projectKey: 'PAY' },
        })),
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('shows no sibling of a series of three, even with meaning', () => {
    const title = (name: string) => `RCI ${name} - Requirements v16.0`;
    const body = 'The requirements for this release.';
    const siblings = ['Points', 'Weeks'].map((name, i) =>
      neighbour(`PARTNER-445${i}`, title(name), body, -9),
    );
    expect(
      similarIssues({
        issue: record('PARTNER-4464'),
        text: { summary: title('Clubs'), description: body },
        neighbours: siblings.map((one) => ({ ...one, meaning: 0.95 })),
        now: NOW,
        meaningFloor: 0.55,
      }),
    ).toEqual([]);
  });

  it('with a model, shows a duplicate worded differently; without one, not', () => {
    const issue = record('INSURANCE-179', {
      summary: 'Cancel and refund for new verticals',
      components: ['Cancellation'],
    });
    const text = { summary: issue.summary, description: '' };
    const reworded = neighbour(
      'INSURANCE-200',
      'Back office cancellation quoting fails',
      'The protection cancellation quote is outside the order operation.',
      0,
      { components: ['Cancellation'] },
    );
    // Meaning found it, words didn't: joined with its similarity.
    const fused = withMeaning(
      [],
      [{ key: 'INSURANCE-200', similarity: 0.95 }],
      () => [reworded],
    );
    expect(
      fused.find((one) => one.issue.key === 'INSURANCE-200')?.meaning,
    ).toBe(0.95);
    const shown = similarIssues({
      issue,
      text,
      neighbours: fused,
      now: NOW,
      meaningFloor: 0.55,
    });
    expect(shown.map((one) => one.issue.key)).toContain('INSURANCE-200');
    expect(shown[0].reasons).toContain('Their titles mean much the same');
    // Without a model, words alone: nothing in common, nothing shown.
    expect(
      similarIssues({ issue, text, neighbours: fused, now: NOW }).map(
        (one) => one.issue.key,
      ),
    ).not.toContain('INSURANCE-200');
  });

  it('never pairs an issue with an epic, nor an epic with an issue', () => {
    const task = record('STAYS-6', {
      summary: 'Accommodations Support',
      type: 'Task',
    });
    const epic = neighbour('STAYS-19', 'Hotels Support', '', -9, {
      type: 'Epic',
    });
    const like = [{ ...epic, meaning: 0.95 }];
    const options = { now: NOW, meaningFloor: 0.55 };
    expect(
      similarIssues({
        issue: task,
        text: { summary: task.summary, description: '' },
        neighbours: like,
        ...options,
      }),
    ).toEqual([]);
    expect(
      similarIssues({
        issue: { ...task, type: 'Epic' },
        text: { summary: task.summary, description: '' },
        neighbours: like,
        ...options,
      }).map((one) => one.issue.key),
    ).toEqual(['STAYS-19']);
  });

  it('is nothing without neighbours', () => {
    expect(similarIssues({ issue, text, neighbours: [], now: NOW })).toEqual(
      [],
    );
  });
});

describe('what a report states exactly', () => {
  it('reads paths (of URLs too), status codes, errors, quotes and identifiers, not issue keys', () => {
    const found = [
      ...symptomsOf(
        'See https://shop.example.com/my-account/orders/ and /api/v2/refunds: status 404, TypeError thrown, message "Card was declined twice", code ERR_4012 on orderId, like EXPE-12.',
      ).values(),
    ];
    expect(found).toEqual(
      expect.arrayContaining([
        '/my-account/orders',
        '/api/v2/refunds',
        'HTTP 404',
        'TypeError',
        '“Card was declined twice”',
        'ERR_4012',
        'orderId',
      ]),
    );
    expect(found).not.toContain('EXPE-12');
  });
});

describe('the query', () => {
  it('asks for the summary’s words first, then the description’s, each once', () => {
    expect(
      queryTerms({
        summary: 'Invoice PDF broken',
        description: 'The invoices page: the PDF download breaks.',
      }),
      // "breaks" isn't "broken"'s stem: both are asked for.
    ).toEqual(['invoice', 'pdf', 'broken', 'page', 'download', 'breaks']);
  });
});
