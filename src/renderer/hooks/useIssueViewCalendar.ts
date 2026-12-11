import { useMemo, useState } from 'react';
import type { Issue } from '../../shared/data/models';
import type { IssueDisplay } from '../../shared/issue-display';
import type { ReleaseMark } from '../../shared/release-lanes';
import { releaseGroupOpen, type IssueViewGroup } from '../view-models/issueRow';
import { runCommand, useCommandOffered } from './useCommands';
import { useIssueCalendar } from './useIssueCalendar';

const openRelease = (name: string) =>
  void runCommand('releases.open', { name });

/**
 * A view of issues' Calendar (`useIssueCalendar`, while it shows): its day
 * in view, range and events, and a day on its own, whose releases' groups
 * open with ↗, all unfolded at first (the page's folds are its list's).
 */
export function useIssueViewCalendar({
  place,
  enabled,
  releasesOnly,
  display,
  setDisplay,
  issues,
  groups,
  now,
  dayReleases,
}: {
  /** The view's storage key (`useIssueCalendar`). */
  place: string;
  enabled: boolean;
  /** A calendar of releases (`useIssueCalendar`). */
  releasesOnly?: boolean;
  display: IssueDisplay;
  setDisplay: (change: Partial<IssueDisplay>) => void;
  /** What it places: drafts and what the filters let through. */
  issues: readonly Issue[];
  groups: readonly IssueViewGroup[];
  now: number;
  dayReleases?: Readonly<Record<string, readonly ReleaseMark[]>>;
}) {
  // A release's Open only while Releases is on (Settings › Features).
  const releasesOn = useCommandOffered('releases.open');
  const calendar = useIssueCalendar({
    place,
    enabled,
    releasesOnly,
    display,
    setDisplay,
    issues,
    groups,
    now,
    dayReleases,
  });
  const dayGroups = useMemo(
    () =>
      calendar.dayGroups.map((group) => ({
        ...group,
        ...releaseGroupOpen(group, releasesOn ? openRelease : undefined),
      })),
    [calendar.dayGroups, releasesOn],
  );
  const [dayFolded, setDayFolded] = useState<string[]>([]);
  return {
    ...calendar,
    dayGroups,
    /** The releases shipping on each day, if it places them. */
    dayReleases,
    dayFolded,
    setDayFolded,
    /** A day on its own shows nothing: no issue on it, no release that day. */
    dayEmpty:
      dayGroups.every((group) => group.issues.length === 0) &&
      !dayReleases?.[calendar.date],
  };
}
