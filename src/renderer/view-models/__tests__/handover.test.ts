import { describe, expect, it } from 'vitest';
import type { Handover, HandoverIssue } from '../../../shared/handover';
import { blockedKeys, blockingText, handoverTag } from '../handover';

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
          evidence: { text: 'A-2 blocks B-1', keys: ['A-2', 'B-1'] },
        },
      ],
      reassignTo: TOM,
    }),
  ],
  onlyYou: [item('A-1')],
  people: [TOM],
};

const MENTION = {
  kind: 'mention' as const,
  label: 'Ana Pop mentioned you',
  person: { id: 'ana', name: 'Ana Pop' },
  evidence: { text: 'Ana Pop mentioned you' },
};

describe('the handover on its page', () => {
  it('leaves blocking to the row’s own red pill, and names the other reasons', () => {
    expect(handoverTag(handover.waiting[0])).toBeUndefined();
    expect(
      handoverTag({
        ...handover.waiting[0],
        reasons: [...handover.waiting[0].reasons, MENTION],
      }),
    ).toEqual({ label: 'Ana Pop mentioned you', tone: 'rev' });
    expect(handoverTag(handover.onlyYou[0])).toBeUndefined();
  });

  it('banners only whom it blocks: which issue, and whose', () => {
    expect(blockingText(handover.waiting[0])).toBe('B-1 (Tom Reyes)');
    expect(blockedKeys(handover.waiting[0])).toEqual(['B-1']);
    expect(
      blockingText({ ...handover.waiting[0], reasons: [MENTION] }),
    ).toBeUndefined();
    expect(blockingText(handover.onlyYou[0])).toBeUndefined();
  });
});
