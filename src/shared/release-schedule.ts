// When an issue ships: its soonest upcoming fix version, across projects
// (query `releases`, merged by `releaseKey`), and how far off that is. What
// the Release grouping and the filter bar's Upcoming / Next / Late read
// (docs/plans/release-attention.md). Pure.

import {
  addDays,
  dayStart,
  isoDate,
  workingDaysBetween,
  type WorkCalendar,
} from './calendar';
import { formatShortDay, plural } from './format';
import {
  compareReleaseNames,
  compareVersions,
  releaseLine,
} from './release-names';
import type { ReleaseLane } from './release-lanes';
import {
  releaseDaysLeft,
  releaseKey,
  type UpcomingRelease,
} from './release-readiness';

/** The releases still to ship, and the day they're read on. */
export interface ReleaseSchedule {
  /** Every project's unreleased versions, soonest first (query `releases`). */
  releases: readonly UpcomingRelease[];
  now: number;
  /** Working days and days off: how many working days are left. */
  calendar: WorkCalendar;
  /**
   * The Releases page's releases (shipped, current, next; `releaseLanes`):
   * given, the Release grouping is one group per lane, in its order, empty
   * ones too, each issue in the first lane it's in.
   */
  lanes?: readonly ReleaseLane[];
  /**
   * The same releases where they don't make the groups (My work): they
   * only say each line's Current, knowing what shipped.
   */
  known?: readonly ReleaseLane[];
}

/** An issue's release: an upcoming one when any of its versions is. */
export interface IssueRelease {
  key: string;
  name: string;
  /** Unreleased; absent: released (or a version the site no longer lists). */
  upcoming?: UpcomingRelease;
}

/** Upcoming, then released, then left behind: what an issue's release is first. */
const tierOf = ({ upcoming }: IssueRelease) =>
  !upcoming ? 1 : upcoming.leftBehind ? 2 : 0;

/**
 * The release an issue ships in first: of its fix versions, the upcoming one
 * soonest (a late Current first, undated last), skipping those left behind;
 * with none, a released one, the first by name; with nothing else, the
 * highest of those left behind. Undefined without a fix version.
 */
export function issueRelease(
  fixVersions: readonly string[] | undefined,
  releases: readonly UpcomingRelease[],
): IssueRelease | undefined {
  let best: (IssueRelease & { at: number }) | undefined;
  for (const name of fixVersions ?? []) {
    const key = releaseKey(name);
    const at = releases.findIndex((release) => release.key === key);
    const found =
      at >= 0
        ? { key, name: releases[at].name, upcoming: releases[at], at }
        : { key, name, at: Infinity };
    if (!best) {
      best = found;
      continue;
    }
    const tier = tierOf(found);
    const order =
      tier - tierOf(best) ||
      (tier === 2
        ? compareReleaseNames(best.name, found.name)
        : found.at === best.at
          ? compareReleaseNames(found.name, best.name)
          : found.at - best.at);
    if (order < 0) best = found;
  }
  if (!best) return undefined;
  const { at: _at, ...release } = best;
  return release;
}

const today = (now: number) => isoDate(new Date(now));

/** Unreleased with its day gone by. */
export const isLate = (release: UpcomingRelease, now: number) =>
  !!release.date && release.date < today(now);

/**
 * Working days until it ships: before its day starts, 0 on the day, below
 * 0 once late (from the day after its own, at least 1); null without a
 * date, or left behind. What a rule's _Release in_ compares.
 */
export function releaseWorkingDays(
  release: UpcomingRelease,
  now: number,
  calendar: WorkCalendar,
): number | null {
  if (!release.date || release.leftBehind) return null;
  if (release.date === today(now)) return 0;
  if (isLate(release, now)) {
    const late = workingDaysBetween(
      dayStart(addDays(release.date, 1)),
      now,
      calendar,
    );
    return -Math.max(1, Math.round(late));
  }
  return releaseDaysLeft(release.date, now, calendar) ?? 0;
}

/**
 * How soon it ships: `Tue 24 Nov · 3 working days left`, `Tue 24 Nov · due
 * today`, `Tue 17 Nov · 2 working days late`; `Tue 17 Nov · not marked
 * released` for one left behind; `no release date`.
 */
export function releaseDueText(
  release: UpcomingRelease,
  now: number,
  calendar: WorkCalendar,
): string {
  if (!release.date) return 'no release date';
  const day = formatShortDay(dayStart(release.date), { near: now });
  const days = releaseWorkingDays(release, now, calendar);
  if (days === null) return `${day} · not marked released`;
  if (days === 0 && release.date === today(now)) return `${day} · due today`;
  if (days < 0) return `${day} · ${plural(-days, 'working day')} late`;
  return days > 0
    ? `${day} · ${plural(days, 'working day')} left`
    : `${day} · next working day`;
}

/**
 * `{release}` and `{release.when}` for rule text: the release of these fix
 * versions (`issueRelease`), and how soon it ships (`releaseDueText`, empty
 * when it isn't upcoming or has no date).
 */
export function releasePlaceholders(
  fixVersions: readonly string[] | undefined,
  releases: readonly UpcomingRelease[],
  now: number,
  calendar: WorkCalendar,
): { release: string; 'release.when': string } {
  const found = issueRelease(fixVersions, releases);
  const upcoming = found?.upcoming;
  return {
    release: found?.name ?? '',
    'release.when': upcoming?.date
      ? releaseDueText(upcoming, now, calendar)
      : '',
  };
}

/**
 * The filter bar's Release values that read the schedule, beside the
 * version names: `upcoming` (unreleased, not late), `next` (its project's
 * next to ship in each line, `isNextToShip`, late or not), `late`
 * (a line's Current with its day gone; one it left behind isn't late).
 */
export const RELEASE_WHEN = {
  upcoming: 'when:upcoming',
  next: 'when:next',
  late: 'when:late',
} as const;

/**
 * The Release filter's choices by when, each with the mark of the releases
 * it lets through (`ReleasePlace`): upcoming ones still to come, the next
 * to ship current, a late one late.
 */
export const RELEASE_WHEN_CHOICES = [
  {
    id: RELEASE_WHEN.upcoming,
    label: 'Upcoming',
    releaseMark: { role: 'next', late: false },
  },
  {
    id: RELEASE_WHEN.next,
    label: 'Next release',
    releaseMark: { role: 'current', late: false },
  },
  {
    id: RELEASE_WHEN.late,
    label: 'Late',
    releaseMark: { role: 'current', late: true },
  },
] as const;

/**
 * Whether `release` is the project's next to ship in its line: the lowest
 * semantic version it has from the line's Current up (`releaseLanes`, which
 * knows what shipped). A lower one left unreleased never is, whatever its
 * day; a line without a Current has none.
 */
function isNextToShip(
  release: UpcomingRelease,
  project: string,
  releases: readonly UpcomingRelease[],
  lanes: readonly ReleaseLane[],
): boolean {
  if (!release.projects.includes(project)) return false;
  const line = releaseLine(release.name);
  const current = lanes.find(
    (lane) => lane.role === 'current' && lane.line === line,
  );
  if (!current || compareVersions(release.name, current.name) < 0) return false;
  return !releases.some(
    (other) =>
      other.projects.includes(project) &&
      releaseLine(other.name) === line &&
      compareVersions(other.name, current.name) >= 0 &&
      compareVersions(other.name, release.name) < 0,
  );
}

/** Whether an issue is in a release the value names (`when:…`). */
export function matchesReleaseWhen(
  issue: { projectKey: string; fixVersions?: readonly string[] },
  value: string,
  releases: readonly UpcomingRelease[],
  lanes: readonly ReleaseLane[],
  now: number,
): boolean {
  const keys = new Set((issue.fixVersions ?? []).map(releaseKey));
  if (keys.size === 0) return false;
  if (value === RELEASE_WHEN.next) {
    return releases.some(
      (release) =>
        keys.has(release.key) &&
        isNextToShip(release, issue.projectKey, releases, lanes),
    );
  }
  const late = value === RELEASE_WHEN.late;
  return releases.some((release) => {
    if (!keys.has(release.key) || isLate(release, now) !== late) return false;
    return (
      !late ||
      lanes.some((lane) => lane.role === 'current' && lane.key === release.key)
    );
  });
}
