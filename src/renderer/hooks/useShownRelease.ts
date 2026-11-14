import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { releaseDaysLeft } from '../../shared/release-readiness';
import { useReleaseReadiness } from '../data/useReleaseReadiness';
import type { IssueViewGroup } from '../view-models/issueRow';
import {
  readinessGroups,
  readinessHead,
  readinessKeys,
} from '../view-models/releaseReadiness';
import { useCalendarPrefs } from './useCalendarPrefs';
import { useIssueFilters } from './useIssueFilters';
import { useReleaseCommands } from './useReleaseCommands';

/**
 * A project page's release readiness, while its Release filter shows one
 * release: the groups pinned over its list (`pinned`), the head's line, and
 * the release's commands. Null parts while it shows all or several.
 */
export function useShownRelease({
  pageId,
  projectKey,
  issues,
  now,
}: {
  pageId: string;
  projectKey: string;
  /** The project's issues as its page counts them. */
  issues: readonly Issue[] | undefined;
  now: number;
}) {
  const shown = useIssueFilters(pageId).filters.release;
  const name = shown?.length === 1 ? shown[0] : '';
  const read = useReleaseReadiness(projectKey, name);
  const readiness = name ? read.data?.readiness : undefined;
  const { workingDays, daysOff } = useCalendarPrefs();
  const daysLeft = readiness
    ? releaseDaysLeft(readiness.date, now, { workingDays, daysOff })
    : null;
  const release = useMemo(
    () => (name ? { project: projectKey, name } : null),
    [name, projectKey],
  );
  useReleaseCommands(release);

  const byKey = useMemo(
    () => new Map((issues ?? []).map((issue) => [issue.key, issue])),
    [issues],
  );
  const pinned = useMemo(() => {
    if (!readiness) return null;
    const keys = readinessKeys(readiness);
    return {
      keys,
      group: (_issues: Issue[], at: number): IssueViewGroup[] =>
        readinessGroups(readiness, byKey, at, daysLeft),
      // In its tag but not in it: the Release filter leaves them out.
      also: readiness.notInRelease.flatMap((row) => {
        const issue = byKey.get(row.key);
        return issue ? [issue] : [];
      }),
    };
  }, [readiness, byKey, daysLeft]);
  return {
    release,
    readiness: readiness ?? null,
    pinned,
    head: readiness ? readinessHead(readiness, daysLeft, now) : null,
  };
}
