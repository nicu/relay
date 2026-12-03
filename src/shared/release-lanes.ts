// The Releases page's releases (docs/plans/releases-page.md): for each
// release line (`BE - 2.85.0` and `FE - 2.85.0` are two lines, `4.2` and
// `v4.2.0` one release of the unnamed line), what shipped last (Recent),
// what ships now (Current) and after it (Next), across every project, in
// date order. Pure: the page's list, its grouping and its head read them
// the same way.

import { dayStart, isoDate } from './calendar';
import type { WorkCalendar } from './calendar';
import { formatShortDay } from './format';
import { compareVersions, releaseLine } from './release-names';
import {
  releaseKey,
  upcomingReleases,
  type UpcomingRelease,
} from './release-readiness';
import { issueRelease, isLate, releaseDueText } from './release-schedule';

export type ReleaseRole = 'recent' | 'current' | 'next';

export const RELEASE_ROLE_LABEL: Record<ReleaseRole, string> = {
  recent: 'Shipped',
  current: 'Current',
  next: 'Next',
};

/**
 * Where a release stands; no role: left behind by its line. Only a Current
 * is ever late: one it left behind with its day gone was superseded, and
 * nobody marked it released.
 */
export interface ReleasePlace {
  role: ReleaseRole | null;
  late: boolean;
}

/** One of the page's releases: its role in its line, across its projects. */
export interface ReleaseLane extends UpcomingRelease {
  role: ReleaseRole;
  released: boolean;
  /** Its line: the name without its number (`BE`), '' for a bare `4.2`. */
  line: string;
}

type Versions = Readonly<
  Record<string, readonly { name: string; releaseDate?: string }[]>
>;

/** By semantic version, lowest first. */
const byVersion = (a: UpcomingRelease, b: UpcomingRelease) =>
  compareVersions(a.name, b.name);

/**
 * A line's Current among its unreleased ones, in version order: the highest
 * whose day has come (those under it were never marked released), else the
 * lowest.
 */
const currentOf = (
  ordered: readonly UpcomingRelease[],
  today: string,
): UpcomingRelease | undefined =>
  ordered.filter((release) => release.date && release.date <= today).at(-1) ??
  ordered[0];

/**
 * Per release line, across every project (a release shipped in any project
 * is shipped):
 * - **Recent**: the line's highest shipped version.
 * - **Current**: of the unreleased versions above it, the highest whose day
 *   has come (late: Jira wasn't told it shipped, or it's still going out),
 *   else the lowest (`currentOf`).
 * - **Next**: every unreleased version above Current.
 *
 * Semantic versions decide what comes before what; days only say what's
 * due. Versions under those are left behind. Shown in date order, a shipped
 * one first on the same day; undated last. `today`: `YYYY-MM-DD`.
 */
export function releaseLanes(
  open: Versions,
  released: Versions,
  today: string,
): ReleaseLane[] {
  return lanesOf(upcomingReleases(open), released, today);
}

/** `releaseLanes`, the unreleased already merged. */
function lanesOf(
  upcoming: readonly UpcomingRelease[],
  released: Versions,
  today: string,
): ReleaseLane[] {
  const shipped = upcomingReleases(released);
  const shippedKeys = new Set(shipped.map((release) => release.key));
  const unreleased = upcoming.filter(
    (release) => !shippedKeys.has(release.key),
  );
  const lines = new Set<string>();
  const byLine = (list: readonly UpcomingRelease[]) => {
    const grouped = new Map<string, UpcomingRelease[]>();
    for (const release of list) {
      const line = releaseLine(release.name);
      lines.add(line);
      grouped.set(line, [...(grouped.get(line) ?? []), release]);
    }
    return grouped;
  };
  const shippedIn = byLine(shipped);
  const unreleasedIn = byLine(unreleased);
  const lanes: ReleaseLane[] = [];
  const add = (release: UpcomingRelease | undefined, role: ReleaseRole) => {
    if (release)
      lanes.push({
        ...release,
        role,
        released: role === 'recent',
        line: releaseLine(release.name),
      });
  };
  for (const line of lines) {
    const recent = shippedIn.get(line)?.sort(byVersion).at(-1);
    const above = (unreleasedIn.get(line) ?? [])
      .filter((release) => !recent || byVersion(release, recent) > 0)
      .sort(byVersion);
    const current = currentOf(above, today);
    add(recent, 'recent');
    add(current, 'current');
    if (current)
      for (const release of above)
        if (byVersion(release, current) > 0) add(release, 'next');
  }
  return lanes.sort(
    (a, b) =>
      Number(a.date === null) - Number(b.date === null) ||
      (a.date ?? '').localeCompare(b.date ?? '') ||
      Number(!a.released) - Number(!b.released) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/**
 * The upcoming releases as everything that picks an issue's release reads
 * them (query `releases`, the rules): each left behind marked, by the same
 * Current the Releases page has. One under it with its day still to come
 * (an older version's hotfix) isn't. `today`: `YYYY-MM-DD`.
 */
export function standingReleases(
  open: Versions,
  released: Versions,
  today: string,
): UpcomingRelease[] {
  const releases = upcomingReleases(open);
  const lanes = lanesOf(releases, released, today);
  const now = dayStart(today);
  return releases.map((release) => {
    const { role } = upcomingRole(release, releases, now, lanes);
    const coming = !!release.date && release.date >= today;
    return role || coming ? release : { ...release, leftBehind: true };
  });
}

/**
 * An upcoming release's place (My work's Release groups, the calendar): its
 * line's Current, Next above it, no role under it (left behind). Current is
 * the page's when `lanes` are given, as they know what shipped; until
 * they're read, the upcoming ones' (`currentOf`). Late: a Current with its
 * day gone.
 */
export function upcomingRole(
  release: UpcomingRelease,
  releases: readonly UpcomingRelease[],
  now: number,
  lanes?: readonly ReleaseLane[],
): ReleasePlace {
  const line = releaseLine(release.name);
  const current = lanes
    ? lanes.find((lane) => lane.role === 'current' && lane.line === line)
    : currentOf(
        releases
          .filter((other) => releaseLine(other.name) === line)
          .sort(byVersion),
        isoDate(new Date(now)),
      );
  if (!current) return { role: null, late: false };
  if (current.key === release.key)
    return { role: 'current', late: isLate(release, now) };
  return {
    role: byVersion(release, current) > 0 ? 'next' : null,
    late: false,
  };
}

/**
 * Issues with their release's day (`releaseDate`), for a calendar placed by
 * Release: the lane they're in (the Releases page), else the soonest
 * upcoming of their fix versions.
 */
export function withReleaseDates<T extends { fixVersions?: string[] }>(
  issues: readonly T[],
  lanes: readonly ReleaseLane[] | undefined,
  releases: readonly UpcomingRelease[],
): (T & { releaseDate?: string })[] {
  return issues.map((issue) => {
    const date = lanes
      ? laneOf(issue.fixVersions, lanes)?.date
      : issueRelease(issue.fixVersions, releases)?.upcoming?.date;
    return date ? { ...issue, releaseDate: date } : issue;
  });
}

/** A release on a calendar: where it stands, and what hovering says. */
export interface ReleaseMark extends ReleasePlace {
  key: string;
  name: string;
  line: string;
  date: string | null;
  projects: readonly string[];
  /** `4.2 · Current · NW, SHIP`, `3.5.0 · Not marked released · NW`. */
  title: string;
}

/**
 * Every release a calendar is of, each once: the page's (shipped, current,
 * next, as they are there), then every other upcoming one (Next when above
 * Current, else no role). Those without a day too, for the filter.
 */
export function releaseMarks(
  lanes: readonly ReleaseLane[],
  releases: readonly UpcomingRelease[],
  now: number,
): ReleaseMark[] {
  const marks = new Map<string, ReleaseMark>();
  const add = (release: UpcomingRelease, { role, late }: ReleasePlace) => {
    if (marks.has(release.key)) return;
    const { key, name, date, projects } = release;
    const standing = role
      ? `${RELEASE_ROLE_LABEL[role]}${late ? ', late' : ''}`
      : isLate(release, now)
        ? 'Not marked released'
        : '';
    const title = [name, standing, projects.join(', ')]
      .filter(Boolean)
      .join(' · ');
    const line = releaseLine(name);
    marks.set(key, { key, name, line, date, projects, role, late, title });
  };
  for (const lane of lanes)
    add(lane, {
      role: lane.role,
      late: !lane.released && isLate(lane, now),
    });
  for (const release of releases)
    add(release, upcomingRole(release, releases, now, lanes));
  return [...marks.values()];
}

/** The dated ones by their day, by name on a day. */
export function releasesByDay(
  marks: readonly ReleaseMark[],
): Record<string, ReleaseMark[]> {
  const days: Record<string, ReleaseMark[]> = {};
  for (const mark of marks) if (mark.date) (days[mark.date] ??= []).push(mark);
  for (const onDay of Object.values(days))
    onDay.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
  return days;
}

/** The lane an issue's fix versions put it in: the first, in the page's order. */
export function laneOf(
  fixVersions: readonly string[] | undefined,
  lanes: readonly ReleaseLane[],
): ReleaseLane | undefined {
  const keys = new Set((fixVersions ?? []).map(releaseKey));
  return lanes.find((lane) => keys.has(lane.key));
}

/**
 * A lane's header line: `Shipped · Tue 17 Nov`, `Current · Fri 27 Nov · 5
 * working days left`, `Next · no release date`.
 */
export function laneDetail(
  lane: ReleaseLane,
  now: number,
  calendar: WorkCalendar,
): string {
  const role = RELEASE_ROLE_LABEL[lane.role];
  if (lane.released)
    return lane.date
      ? `${role} · ${formatShortDay(dayStart(lane.date), { near: now })}`
      : role;
  return `${role} · ${releaseDueText(lane, now, calendar)}`;
}

/**
 * Where a release stands in time, for a list of the ones issues name (the
 * Release filter's menu), by semantic version and day as the Releases page
 * decides (`releaseLanes`): current (now, late when its day is gone), next
 * (to come) or shipped (past: marked released, or under its line's Current,
 * which came after it). Null until the releases are read, so nothing claims
 * a place.
 */
export type ReleaseStanding = 'current' | 'next' | 'shipped';

/**
 * The order a menu shows them in: what's in play first (current, then
 * next), then the past, which only grows as time goes on.
 */
export const RELEASE_STANDINGS: readonly ReleaseStanding[] = [
  'current',
  'next',
  'shipped',
];

export const RELEASE_STANDING_LABEL: Record<ReleaseStanding, string> = {
  current: 'Current',
  next: 'Next',
  shipped: 'Shipped',
};

/**
 * A release name's standing, its place's mark and its day: a lane's role
 * when the Releases page has it, else an unreleased one's (`upcomingRole`);
 * neither, it shipped. One under its line's Current shipped before it,
 * marked released or not, unless its day is still ahead (a hotfix to come).
 */
export function releaseStanding(
  name: string,
  releases: readonly UpcomingRelease[] | undefined,
  lanes: readonly ReleaseLane[] | undefined,
  now: number,
): {
  standing: ReleaseStanding;
  place: ReleasePlace;
  date: string | null;
} | null {
  if (!releases) return null;
  const key = releaseKey(name);
  const lane = lanes?.find((one) => one.key === key);
  const upcoming = releases.find((one) => one.key === key);
  const date = upcoming?.date ?? lane?.date ?? null;
  if (
    (lane && (lane.released || lane.role === 'recent')) ||
    (!lane && !upcoming)
  ) {
    return {
      standing: 'shipped',
      place: { role: 'recent', late: false },
      date,
    };
  }
  const place =
    lane && lane.role === 'current'
      ? { role: 'current' as const, late: isLate(lane, now) }
      : lane
        ? { role: lane.role, late: false }
        : upcomingRole(upcoming!, releases, now, lanes);
  if (place.role === 'current') return { standing: 'current', place, date };
  if (place.role === 'next') return { standing: 'next', place, date };
  // Under its line's Current: shipped, unless its day is still to come.
  if (date && date > isoDate(new Date(now))) {
    return { standing: 'next', place: { role: 'next', late: false }, date };
  }
  return { standing: 'shipped', place: { role: 'recent', late: false }, date };
}
