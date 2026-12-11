// A day's standup notes as My work draws issues (docs/plans/standup.md): its
// sections as a grouping (Yesterday, Today, Blockers), each issue once with
// its activity as a pill; what it rests on is its reason bar's, in the side
// panel (`standupReason`).

import { ACTIVITY_NOUNS, type ActivityKind } from '../../shared/activity';
import { parseIsoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { formatDay, formatDuration } from '../../shared/format';
import {
  ACTIVITY_LABELS,
  SECTION_TITLES,
  standupPlaces,
  yesterdayTitle,
  type Standup,
  type StandupActivity,
  type StandupLine,
  type StandupSection,
} from '../../shared/standup';
import { evidenceKinds } from '../../shared/timesheet';
import type { GroupTone, IssueGroup } from '../../shared/workflow';
import type { IssueRowTag } from './issueRow';

/** Each activity's pill: done green, work the accent, waiting on others the review hue, blocked red. */
const ACTIVITY_TONES: Record<StandupActivity, IssueRowTag['tone']> = {
  finished: 'ok',
  closed: 'muted',
  worked: 'sel',
  started: 'sel',
  inProgress: 'sel',
  raised: 'rev',
  handedOff: 'rev',
  discussed: 'muted',
  updated: 'muted',
  blocked: 'bad',
};

const SECTION_TONES: Record<StandupSection, GroupTone> = {
  yesterday: 'ok',
  today: 'sel',
  blockers: 'bad',
};

/** A line's pill: its activity, in its tone. */
export function standupTag(line: StandupLine): IssueRowTag {
  return {
    label: ACTIVITY_LABELS[line.activity],
    tone: ACTIVITY_TONES[line.activity],
  };
}

/**
 * The standup's sections as groups of `issues` (what the filters let
 * through), each in the section it shows in (`standupPlaces`): Yesterday,
 * Today and Blockers, empty ones too, so the board keeps its columns (a
 * list leaves them out: `useIssueViewGroups`, Inbox's standup item).
 */
export function standupGroups(
  standup: Standup,
  issues: readonly Issue[],
): (IssueGroup<Issue> & { detail?: string })[] {
  const places = standupPlaces(standup);
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));
  const carried = standup.carriedFrom
    ? `carried from ${formatDay(parseIsoDate(standup.carriedFrom))}`
    : undefined;
  return (['yesterday', 'today', 'blockers'] as const).map((section) => ({
    id: `standup:${section}`,
    title:
      section === 'yesterday'
        ? yesterdayTitle(standup)
        : SECTION_TITLES[section],
    marker: { kind: 'dot', tone: SECTION_TONES[section] },
    // In the section's own order (busiest first, Done on top).
    issues: standup[section].flatMap((line) => {
      if (places.get(line.issueKey)?.section !== section) return [];
      const issue = byKey.get(line.issueKey);
      return issue ? [issue] : [];
    }),
    ...(section === 'yesterday' && carried ? { detail: carried } : {}),
  }));
}

/** `2 commits`, `1 status move`. */
const countOf = (kind: ActivityKind, n: number) =>
  `${n} ${ACTIVITY_NOUNS[kind][n === 1 ? 0 : 1]}`;

/**
 * The reason bar over a picked issue: its activity, then what it rests on
 * (`Worked on: 2 commits, 7 status moves · 4h 30m`), else where it stands
 * (`Blocked: Blocked by NW-9`).
 */
export function standupReason(line: StandupLine): {
  lead: string;
  text: string;
} {
  const counts = evidenceKinds(
    line.evidence.filter((e) => e.kind !== 'worklog'),
  )
    .map(({ kind, signals }) => countOf(kind, signals.length))
    .join(', ');
  const time = line.seconds ? formatDuration(line.seconds) : '';
  const lead = `${ACTIVITY_LABELS[line.activity]}:`;
  const text = [counts, time].filter(Boolean).join(' · ');
  // Nothing done on it: where it stands, or what blocks it.
  return { lead, text: text || line.said };
}
