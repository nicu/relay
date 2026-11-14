import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { Handover, HandoverIssue } from '../../../shared/handover';
import {
  handoverCards,
  handoverGroups,
  handoverPost,
  handoverTag,
  postLabel,
} from '../handover';

const status = {
  id: '3',
  name: 'In Progress',
  category: 'indeterminate',
} as const;
const TOM = { id: 'tom', name: 'Tom Reyes' };
const item = (
  key: string,
  extra: Partial<HandoverIssue> = {},
): HandoverIssue => ({
  key,
  summary: `${key} summary`,
  status,
  type: 'Task',
  reasons: [],
  draft: `Draft of ${key}. Left: `,
  ...extra,
});
const handover: Handover = {
  date: '2026-11-19',
  absence: { start: '2026-11-20', end: '2026-11-20', back: '2026-11-23' },
  waiting: [
    item('A-2', {
      reasons: [
        {
          kind: 'blocks',
          label: 'Blocks B-1 (Tom Reyes)',
          person: TOM,
          evidence: { text: 'A-2 blocks B-1' },
        },
      ],
      reassignTo: TOM,
    }),
  ],
  onlyYou: [item('A-1')],
  people: [TOM],
};

describe('the handover on My work', () => {
  it('groups who waits apart, each with its reason', () => {
    const issues = ['A-1', 'A-2', 'A-3'].map((key) => MockIssue({ key }));
    expect(
      handoverGroups(handover, issues).map((g) => [
        g.title,
        g.issues.map((i) => i.key),
      ]),
    ).toEqual([
      ['Others wait on you', ['A-2']],
      ['Only you', ['A-1', 'A-3']],
    ]);
    expect(handoverTag(handover.waiting[0])).toEqual({
      label: 'Blocks B-1 (Tom Reyes)',
      tone: 'rev',
    });
    expect(handoverTag(handover.onlyYou[0])).toBeUndefined();
  });

  it('ticks the waiting cards and posts what is ticked, as edited', () => {
    const cards = handoverCards(handover, {});
    expect(cards.map((c) => [c.key, c.ticked, c.who])).toEqual([
      ['A-2', true, 'Tom waits'],
      ['A-1', false, undefined],
    ]);
    const edited = handoverCards(handover, {
      'A-1': { ticked: true, body: 'Mine. Left: nothing' },
      'A-2': { reassign: true },
    });
    expect(handoverPost(handover, edited)).toEqual({
      comments: [
        { key: 'A-2', body: 'Draft of A-2. Left: ' },
        { key: 'A-1', body: 'Mine. Left: nothing' },
      ],
      reassign: [{ key: 'A-2', accountId: 'tom', name: 'Tom Reyes' }],
    });
    expect(postLabel(1)).toBe('Post 1 comment');
  });
});
