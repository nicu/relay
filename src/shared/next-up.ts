// My work's Next grouping (docs/plans/screen-rework.md › Phase 2): where
// each of the user's issues stands, from what's already stored (the
// handover's reasons, statuses, releases' dates): no Jira request.

import { addDays } from './calendar';
import type { Issue } from './data/models';
import type { HandoverIssue } from './handover';
import type { UpcomingRelease } from './release-readiness';
import { issueRelease } from './release-schedule';

/** In this order: an issue is in the first that fits. */
export type NextSection = 'waiting' | 'progress' | 'next' | 'later';

export const NEXT_SECTIONS: readonly NextSection[] = [
  'waiting',
  'progress',
  'next',
  'later',
];

/** How far ahead a release's date makes its To Do issues Up next. */
export const UP_NEXT_DAYS = 14;

/**
 * Each issue's section: `waiting` when someone waits on it (a handover
 * reason: it blocks someone's open issue, a review, a mention, a release),
 * `progress` when its status is in progress, `next` when it's still to do
 * and its release is due within `UP_NEXT_DAYS` (or its day went by), else
 * `later` (done ones too).
 */
export function nextSections(
  issues: readonly Issue[],
  input: {
    waiting: readonly HandoverIssue[];
    releases: readonly UpcomingRelease[];
    /** YYYY-MM-DD. */
    today: string;
  },
): Map<string, NextSection> {
  const waits = new Set(
    input.waiting
      .filter((item) => item.reasons.length > 0)
      .map((item) => item.key),
  );
  const horizon = addDays(input.today, UP_NEXT_DAYS);
  const dueSoon = (issue: Issue) => {
    const release = issueRelease(issue.fixVersions, input.releases)?.upcoming;
    if (!release) return false;
    return !!release.leftBehind || (!!release.date && release.date <= horizon);
  };
  const sectionOf = (issue: Issue): NextSection => {
    const category = issue.status.category;
    if (category === 'done') return 'later';
    if (waits.has(issue.key)) return 'waiting';
    if (category === 'indeterminate') return 'progress';
    return dueSoon(issue) ? 'next' : 'later';
  };
  return new Map(issues.map((issue) => [issue.key, sectionOf(issue)]));
}
