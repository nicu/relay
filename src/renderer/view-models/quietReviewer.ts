// Inbox's Quiet reviewer panel as plain lines (shared/waiting.ts decides):
// what the issue waits on, when it was asked, the person's last activity,
// and who else committed to its code. Activity only: it never says the
// person is away.

import type { Face } from '../../shared/data/models';
import {
  ACTIVITY_ONLY,
  knowsText,
  waitingDate,
  type WaitingOn,
} from '../../shared/waiting';

export interface QuietReviewerView {
  facts: { label: string; value: string }[];
  note: string;
  /** Who else knows this code, most commits first. */
  others: { id: string; face: Face; detail: string }[];
  /** What Reassign says: a review, or the blocker. */
  reassignLabel: string;
}

const firstName = (name: string) => name.split(/\s+/)[0] || name;

export function quietReviewerView(waiting: WaitingOn): QuietReviewerView {
  const who = firstName(waiting.person.name);
  const last = waiting.last;
  const lastParts = [
    last.comment !== undefined && `Jira comment ${waitingDate(last.comment)}`,
    last.transition !== undefined &&
      `transition ${waitingDate(last.transition)}`,
    last.edit !== undefined && `edit ${waitingDate(last.edit)}`,
    last.commit !== undefined && `commit ${waitingDate(last.commit)}`,
  ].filter((part): part is string => !!part);
  const blocks = waiting.blocks.map((one) => {
    const whose = one.mine ? ', yours' : '';
    const release =
      one.fixVersions.length > 0 ? `, in ${one.fixVersions.join(', ')}` : '';
    return `${one.key}${whose}${release}`;
  });
  const facts = [
    ...(waiting.why === 'blocker'
      ? [{ label: 'Blocked by', value: `${waiting.issue.key}, ${who}’s` }]
      : []),
    ...(blocks.length > 0
      ? [{ label: 'Blocks', value: blocks.join('; ') }]
      : []),
    ...(waiting.why === 'review'
      ? [
          {
            label: 'Review asked',
            value:
              waiting.askedAt !== undefined
                ? `of ${who}, ${waitingDate(waiting.askedAt)}`
                : `of ${who}`,
          },
        ]
      : []),
    {
      label: `${who}’s last`,
      value:
        lastParts.length > 0
          ? `${lastParts.join(' · ')} · nothing since`
          : 'nothing in the record',
    },
  ];
  return {
    facts,
    note: ACTIVITY_ONLY,
    others: (waiting.others ?? []).map((one) => ({
      id: one.person.id,
      face: {
        name: one.person.name,
        ...(one.person.avatarUrl ? { avatarUrl: one.person.avatarUrl } : {}),
      },
      detail: knowsText(one),
    })),
    reassignLabel: waiting.why === 'review' ? 'Reassign review' : 'Reassign',
  };
}
