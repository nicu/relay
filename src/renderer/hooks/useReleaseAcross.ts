import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { releaseKeyName } from '../../shared/pages';
import { releaseDaysLeft } from '../../shared/release-readiness';
import { useReleasePage } from '../data/useReleasePage';
import type { IssueViewGroup } from '../view-models/issueRow';
import {
  acrossHead,
  acrossReadiness,
  readinessGroups,
  readinessKeys,
} from '../view-models/releaseReadiness';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useReleaseCommands } from './useReleaseCommands';

/**
 * A release's page across projects (docs/plans/releases.md): its name, the
 * head's line, Still open pinned over its list (as a project page filtered
 * to one release pins it), and the release's commands, each issue moving
 * by its own project.
 */
export function useReleaseAcross({
  releaseKey,
  now,
}: {
  releaseKey: string;
  now: number;
}) {
  const read = useReleasePage(releaseKey);
  const page = read.data;
  const name = page?.total ? page.name : releaseKeyName(releaseKey);
  const { workingDays, daysOff } = useCalendarPrefs();
  const daysLeft = page
    ? releaseDaysLeft(page.first, now, { workingDays, daysOff })
    : null;
  const release = useMemo(() => ({ name }), [name]);
  useReleaseCommands(release);

  const pinned = useMemo(() => {
    if (!page) return undefined;
    const readiness = acrossReadiness(page);
    const keys = readinessKeys(readiness);
    return {
      holds: (issue: Issue) => keys.has(issue.key),
      // Only those the page's filters keep: a project picked narrows it too.
      group: (held: Issue[], at: number): IssueViewGroup[] =>
        readinessGroups(
          readiness,
          new Map(held.map((issue) => [issue.key, issue])),
          at,
          daysLeft,
        ),
    };
  }, [page, daysLeft]);
  return {
    name,
    page: page ?? null,
    pinned,
    head: page ? acrossHead({ ...page, name }, daysLeft, now) : '',
  };
}
