import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import type { Issue, Person } from '../data/models';
import {
  sameWords,
  suggestTriage,
  triageRecord,
  type RelatedVia,
  type TriageInput,
  type TriageRecord,
} from './suggest';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 14, 12);
const OPEN = MockIssueStatus({ name: 'To Do', category: 'new' });
const DONE = MockIssueStatus({ name: 'Done', category: 'done' });

const MARA: Person = { id: 'mara', name: 'Mara Lee' };
const BOGDAN: Person = { id: 'bogdan', name: 'Bogdan Ionescu' };
const TOM: Person = { id: 'tom', name: 'Tom Reyes' };
const ME: Person = { id: 'me', name: 'Alex Morgan' };

const EPICS = [
  { key: 'NW-100', summary: 'Refunds v2' },
  { key: 'NW-300', summary: 'Checkout' },
];

/** A stored issue, as suggestions read it: only what the test names. */
const issue = (
  overrides: Partial<Issue>,
  extra: { components?: string[]; labels?: string[]; resolvedAt?: number } = {},
): TriageRecord =>
  triageRecord(
    MockIssue({
      projectKey: 'NW',
      status: OPEN,
      createdAt: NOW - DAY,
      updatedAt: NOW - DAY,
      ...overrides,
    }),
    extra,
  );

const epic = (key: string) => ({ key, summary: key });

const TRIAGED = issue(
  { key: 'NW-231', summary: 'Refund webhook times out', reporter: MARA },
  { components: ['Checkout API'] },
);

const input = (overrides: Partial<TriageInput> = {}): TriageInput => ({
  issue: TRIAGED,
  me: ME.id,
  now: NOW,
  related: [],
  history: [],
  openEpics: EPICS,
  authors: [],
  assignable: [],
  similar: [],
  dismissed: [],
  ...overrides,
});

const related = (via: RelatedVia, ...issues: TriageRecord[]) =>
  issues.map((one) => ({ issue: one, via }));

const kinds = (out: ReturnType<typeof suggestTriage>) =>
  out.map((one) => `${one.kind}:${one.value}`);

describe('suggestTriage: Epic', () => {
  it('suggests the epic of an issue it links, with that issue as evidence', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue({ key: 'NW-188', epic: epic('NW-100') }),
          issue({ key: 'NW-204', epic: epic('NW-100') }),
        ),
      }),
    );
    expect(kinds(out)).toEqual(['epic:NW-100']);
    expect(out[0].label).toBe('Refunds v2');
    expect(out[0].evidence[0]).toEqual({
      text: 'NW-188 and NW-204, which it links, are in Refunds v2.',
      keys: ['NW-188', 'NW-204'],
    });
  });

  it('suggests nothing on one weak source (a key named in text)', () => {
    const out = suggestTriage(
      input({
        related: related(
          'names',
          issue({ key: 'NW-188', epic: epic('NW-100') }),
        ),
      }),
    );
    expect(out).toEqual([]);
  });

  it('suggests nothing when two sources disagree', () => {
    const out = suggestTriage(
      input({
        related: [
          ...related('link', issue({ key: 'NW-188', epic: epic('NW-100') })),
          ...related('link', issue({ key: 'NW-190', epic: epic('NW-300') })),
        ],
      }),
    );
    expect(out).toEqual([]);
  });

  it('never suggests a closed epic (one not among the open epics)', () => {
    const out = suggestTriage(
      input({
        related: related('link', issue({ key: 'NW-188', epic: epic('NW-50') })),
      }),
    );
    expect(out).toEqual([]);
  });

  it('takes the reporter’s history when 3 of their issues, and more than half, went to one epic', () => {
    const history = ['NW-1', 'NW-2', 'NW-3', 'NW-4'].map((key, i) =>
      issue(
        {
          key,
          reporter: MARA,
          createdAt: NOW - (10 + i) * DAY,
          ...(i < 3 ? { epic: epic('NW-100') } : {}),
        },
        { components: ['Checkout API'] },
      ),
    );
    const one = related(
      'names',
      issue({ key: 'NW-188', epic: epic('NW-100') }),
    );
    const out = suggestTriage(input({ related: one, history }));
    expect(kinds(out)).toEqual(['epic:NW-100']);
    expect(out[0].evidence.map((e) => e.text)).toEqual([
      'NW-188, which it names, is in Refunds v2.',
      '3 of Mara Lee’s last 4 Checkout API issues went there too.',
    ]);
    // The history alone is one source: not enough.
    expect(suggestTriage(input({ history }))).toEqual([]);
  });

  it('doesn’t suggest a value the user dismissed for this issue', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue({ key: 'NW-188', epic: epic('NW-100') }),
        ),
        dismissed: [{ kind: 'epic', value: 'NW-100' }],
      }),
    );
    expect(out).toEqual([]);
  });
});

describe('suggestTriage: Assignee', () => {
  it('suggests who has a linked issue, and adds who committed to its code', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue(
            {
              key: 'NW-188',
              status: DONE,
              assignee: { ...BOGDAN, isMe: false },
            },
            { resolvedAt: NOW - 12 * DAY },
          ),
        ),
        authors: [
          { person: BOGDAN, commits: 7, topFile: 'refunds/webhook.ts' },
          { person: TOM, commits: 2 },
        ],
      }),
    );
    const assignee = out.find((one) => one.kind === 'assignee');
    expect(assignee?.value).toBe('bogdan');
    expect(assignee?.evidence.map((e) => e.text)).toEqual([
      'Has NW-188 (done 12 days ago), which it links.',
      'Made 7 commits to the files NW-188 changed, most to refunds/webhook.ts.',
    ]);
  });

  it('leaves out a linked issue done more than 30 days ago', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue(
            {
              key: 'NW-188',
              status: DONE,
              assignee: { ...BOGDAN, isMe: false },
            },
            { resolvedAt: NOW - 40 * DAY },
          ),
        ),
      }),
    );
    expect(out).toEqual([]);
  });

  it('never suggests someone who can’t be assigned in the project', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue({ key: 'NW-188', assignee: { ...BOGDAN, isMe: false } }),
        ),
        assignable: [TOM],
      }),
    );
    expect(out).toEqual([]);
  });

  it('never suggests the user on their own single source', () => {
    const out = suggestTriage(
      input({
        related: related(
          'link',
          issue({ key: 'NW-188', assignee: { ...ME, isMe: true } }),
        ),
      }),
    );
    expect(out).toEqual([]);
  });

  it('code authors alone are one source: nothing', () => {
    const out = suggestTriage(
      input({ authors: [{ person: BOGDAN, commits: 9, topFile: 'a.ts' }] }),
    );
    expect(out).toEqual([]);
  });
});

describe('sameWords: the similar issues as suggestions', () => {
  const hit = (key: string, over: Partial<Issue> = {}) => ({
    issue: issue({ key, summary: `${key} summary`, ...over }),
    score: 0.6,
    named: 2,
    titled: 2,
    series: false,
    meaning: 0,
    words: ['invoice', 'pdf'],
    symptoms: [],
    reasons: ['Words few similar issues use: invoice, pdf'],
    evidence: { text: 'Words few similar issues use: invoice, pdf' },
  });

  it('turns each into a suggestion with its evidence, in their order', () => {
    const out = sameWords(input({ similar: [hit('NW-176'), hit('NW-219')] }));
    expect(out.map((one) => one.value)).toEqual(['NW-176', 'NW-219']);
    expect(out[0]).toMatchObject({
      kind: 'sameWords',
      label: 'NW-176 summary',
      words: ['invoice', 'pdf'],
    });
    expect(out[0].evidence[0].text).toBe(
      'Words few similar issues use: invoice, pdf',
    );
  });

  it('leaves out issues done long ago', () => {
    const out = sameWords(
      input({
        similar: [
          hit('NW-5', {
            status: DONE,
            createdAt: NOW - 200 * DAY,
            updatedAt: NOW - 120 * DAY,
          }),
        ],
      }),
    );
    expect(out).toEqual([]);
  });
});
