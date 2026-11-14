// The handover before the user's own day off (shared/handover.ts) as My work
// draws it: its two groups (Others wait on you, Only you), each waiting
// issue's strongest reason as its row's pill, and the Handover pane's cards.

import type { Issue } from '../../shared/data/models';
import {
  handoverTagLabel,
  type Handover,
  type HandoverComment,
  type HandoverIssue,
} from '../../shared/handover';
import type { IssueGroup } from '../../shared/workflow';
import type { IssueRowTag } from './issueRow';

/**
 * The handover's groups of `issues` (what the filters let through): Others
 * wait on you, in the handover's order (strongest reason first), then Only
 * you; empty ones too, so the board keeps its columns.
 */
export function handoverGroups(
  handover: Handover,
  issues: readonly Issue[],
): IssueGroup<Issue>[] {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));
  const waiting = new Set(handover.waiting.map((item) => item.key));
  const pick = (items: readonly HandoverIssue[]) =>
    items.flatMap((item) => byKey.get(item.key) ?? []);
  return [
    {
      id: 'handover:waiting',
      title: 'Others wait on you',
      marker: { kind: 'dot', tone: 'rev' },
      issues: pick(handover.waiting),
    },
    {
      id: 'handover:only',
      title: 'Only you',
      marker: { kind: 'dot', tone: 'muted' },
      // Theirs as listed, and any the handover doesn't know yet.
      issues: [
        ...pick(handover.onlyYou),
        ...issues.filter(
          (issue) =>
            !waiting.has(issue.key) &&
            !handover.onlyYou.some((item) => item.key === issue.key),
        ),
      ],
    },
  ];
}

/** A waiting issue's pill: its strongest reason, a person's in the waiting hue. */
export function handoverTag(item: HandoverIssue): IssueRowTag | undefined {
  const label = handoverTagLabel(item);
  if (!label) return undefined;
  return { label, tone: item.reasons[0].person ? 'rev' : 'muted' };
}

/** What the user changed on one of the Handover pane's cards. */
export interface HandoverEdit {
  /** Posted with the others; unset: ticked when others wait on it. */
  ticked?: boolean;
  /** The comment as edited; unset: as prefilled. */
  body?: string;
  /** Also handed to the person waiting. */
  reassign?: boolean;
}

/** One card of the Handover pane. */
export interface HandoverCardView {
  key: string;
  summary: string;
  /** `Tom waits`, `In 2.4.0, due Fri 20 Nov`; none: only the user. */
  who?: string;
  /** Each reason's evidence, for the card's tooltip. */
  why: string;
  ticked: boolean;
  body: string;
  /** Whom it could be handed to, and whether it will be. */
  reassign?: { name: string; on: boolean };
}

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** The pane's cards: waiting issues first, ticked; the rest unticked. */
export function handoverCards(
  handover: Handover,
  edits: Readonly<Record<string, HandoverEdit>>,
): HandoverCardView[] {
  const card = (item: HandoverIssue, waiting: boolean): HandoverCardView => {
    const edit = edits[item.key] ?? {};
    const first = item.reasons[0];
    return {
      key: item.key,
      summary: item.summary,
      ...(first
        ? {
            who: first.person
              ? `${firstName(first.person.name)} waits`
              : first.label,
          }
        : {}),
      why: item.reasons.map((reason) => reason.evidence.text).join('\n'),
      ticked: edit.ticked ?? waiting,
      body: edit.body ?? item.draft,
      ...(item.reassignTo
        ? { reassign: { name: item.reassignTo.name, on: !!edit.reassign } }
        : {}),
    };
  };
  return [
    ...handover.waiting.map((item) => card(item, true)),
    ...handover.onlyYou.map((item) => card(item, false)),
  ];
}

/** What Post sends: the ticked cards' comments, and those to hand on. */
export function handoverPost(
  handover: Handover,
  cards: readonly HandoverCardView[],
): {
  comments: HandoverComment[];
  reassign: { key: string; accountId: string; name: string }[];
} {
  const ticked = cards.filter((card) => card.ticked && card.body.trim());
  const items = new Map(
    [...handover.waiting, ...handover.onlyYou].map((item) => [item.key, item]),
  );
  return {
    comments: ticked.map((card) => ({ key: card.key, body: card.body })),
    reassign: ticked.flatMap((card) => {
      const to = items.get(card.key)?.reassignTo;
      return card.reassign?.on && to
        ? [{ key: card.key, accountId: to.id, name: to.name }]
        : [];
    }),
  };
}

/** `Post 2 comments`. */
export const postLabel = (count: number) =>
  `Post ${count} ${count === 1 ? 'comment' : 'comments'}`;
