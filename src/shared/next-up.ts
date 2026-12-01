// My work's Next grouping (docs/plans/screen-rework.md › Phase 2): where
// each of the user's issues stands, from what's already stored (the
// handover's reasons, statuses, upcoming releases): no Jira request.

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

/**
 * Each issue's section: `waiting` when someone waits on it (a handover
 * reason: it blocks someone's open issue, a review, a mention, a release),
 * `progress` when its status is in progress, `next` when it's still to do
 * and in a release not shipped yet (any day from today on, one whose day
 * went by unreleased, or one with no day yet), else `later` (done ones
 * too, and those in no upcoming release).
 */
export function nextSections(
  issues: readonly Issue[],
  input: {
    waiting: readonly HandoverIssue[];
    releases: readonly UpcomingRelease[];
  },
): Map<string, NextSection> {
  const waits = new Set(
    input.waiting
      .filter((item) => item.reasons.length > 0)
      .map((item) => item.key),
  );
  const upcoming = (issue: Issue) =>
    !!issueRelease(issue.fixVersions, input.releases)?.upcoming;
  const sectionOf = (issue: Issue): NextSection => {
    const category = issue.status.category;
    if (category === 'done') return 'later';
    if (waits.has(issue.key)) return 'waiting';
    if (category === 'indeterminate') return 'progress';
    return upcoming(issue) ? 'next' : 'later';
  };
  return new Map(issues.map((issue) => [issue.key, sectionOf(issue)]));
}
