// Release readiness (the evidence mocks' board 2): for a release (a Jira
// fix version), what is still open; and the release notes drafted from it.
// Pure: the read worker, MCP and tests decide it alike, from stored issues
// and versions.

import { dayStart, workingDaysBetween, type WorkCalendar } from './calendar';
import type { Issue, IssueRef, IssueStatus, IssueSummary } from './data/models';
import type { Evidence } from './evidence';
import { issueKeyProject } from './issue-key';
import {
  compareReleaseNames,
  compareVersions,
  releaseLine,
  releaseName,
  releaseVersion,
} from './release-names';
import { columnOf, EPIC_COLUMNS, statusKind } from './workflow';

/** An issue as readiness reads it. */
export interface ReadinessIssue extends Pick<
  IssueSummary,
  'key' | 'summary' | 'status' | 'epic'
> {
  fixVersions: string[];
}

/** A Jira version of the project. */
export interface ReadinessVersion {
  name: string;
  /** `YYYY-MM-DD`, when set. */
  date: string | null;
  released: boolean;
}

export interface ReadinessInput {
  project: string;
  /** The release as Jira names it (`4.2`). */
  release: string;
  /** The project's issues. */
  issues: readonly ReadinessIssue[];
  /** The project's versions. */
  versions: readonly ReadinessVersion[];
}

/** One issue the release should look at, with why. */
export interface ReadinessRow extends Pick<
  ReadinessIssue,
  'key' | 'summary' | 'status' | 'fixVersions'
> {
  evidence: Evidence;
}

export interface ReleaseReadiness {
  project: string;
  release: string;
  /** `YYYY-MM-DD`, when the version has one. */
  date: string | null;
  released: boolean;
  /** The release after it, for Move to next; null: none. */
  next: string | null;
  /** In the release and not done. */
  open: ReadinessRow[];
  /** Done in Jira. */
  done: number;
  /** Issues in the release. */
  total: number;
}

/** Whether two release names are the same release (`4.2` and `v4.2.0`). */
export function sameRelease(a: string, b: string) {
  const left = releaseName(a);
  const right = releaseName(b);
  if (left && right) {
    // `4.2` is `4.2.0`: missing parts are 0.
    const l = left.split('.').map(Number);
    const r = right.split('.').map(Number);
    return Array.from({ length: Math.max(l.length, r.length) }).every(
      (_, i) => (l[i] ?? 0) === (r[i] ?? 0),
    );
  }
  return a.trim() === b.trim();
}

/**
 * One key per release, so `sameRelease(a, b)` is `releaseKey(a) ===
 * releaseKey(b)`: the number without its trailing zero parts, else the name.
 */
export function releaseKey(name: string) {
  const number = releaseName(name);
  if (!number) return name.trim();
  const parts = number.split('.').map(Number);
  while (parts.length > 1 && parts[parts.length - 1] === 0) parts.pop();
  return `#${parts.join('.')}`;
}

const inRelease = (
  issue: { fixVersions: readonly string[] },
  release: string,
) => issue.fixVersions.some((name) => sameRelease(name, release));

/** Versions in their places: by date (none last), then by number. */
function byPlan(versions: readonly ReadinessVersion[]) {
  // Each version's day and number read once, not at every comparison.
  return versions
    .map((version) => ({
      version,
      at: version.date ? dayStart(version.date) : Infinity,
      number: releaseName(version.name),
    }))
    .sort(
      (a, b) =>
        a.at - b.at ||
        (a.number && b.number
          ? compareReleaseNames(a.number, b.number)
          : a.version.name.localeCompare(b.version.name)),
    )
    .map((entry) => entry.version);
}

/**
 * The unreleased release after `release`: the lowest semantic version above
 * it in its own line (`BE - 3.8.3` → `BE - 3.9.0`, never an FE one or a
 * lower one), from the project's versions and, for one it doesn't list, the
 * fix versions its issues carry. A name without a version (`Sprint 12`):
 * the project's next one by date.
 */
export function nextRelease(
  release: string,
  versions: readonly ReadinessVersion[],
  issues: readonly { fixVersions: readonly string[] }[] = [],
): string | null {
  if (!releaseVersion(release)) {
    const planned = byPlan(versions);
    const at = planned.findIndex((v) => sameRelease(v.name, release));
    if (at < 0) return null;
    return planned.slice(at + 1).find((v) => !v.released)?.name ?? null;
  }
  const line = releaseLine(release);
  const listed = versions.some((v) => sameRelease(v.name, release));
  const names = [
    ...versions.filter((v) => !v.released).map((v) => v.name),
    ...(listed ? [] : issues.flatMap((issue) => issue.fixVersions)),
  ];
  return (
    names
      .filter(
        (name) =>
          releaseVersion(name) &&
          releaseLine(name) === line &&
          compareVersions(name, release) > 0,
      )
      .sort(compareReleaseNames)[0] ?? null
  );
}

/** The release's readiness, from what is stored. */
export function releaseReadiness(input: ReadinessInput): ReleaseReadiness {
  const { release, issues } = input;
  const version = input.versions.find((v) => sameRelease(v.name, release));
  const listed = issues.filter((issue) => inRelease(issue, release));
  const open: ReadinessRow[] = listed
    .filter((issue) => issue.status.category !== 'done')
    .map((issue) => ({
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      fixVersions: issue.fixVersions,
      evidence: { text: issue.status.name, keys: [issue.key] },
    }))
    .sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
  return {
    project: input.project,
    release,
    date: version?.date ?? null,
    released: version?.released ?? false,
    next: nextRelease(release, input.versions, issues),
    open,
    done: listed.length - open.length,
    total: listed.length,
  };
}

/**
 * Working days left before the release day starts (the user's calendar:
 * working days and days off); null without a date.
 */
export function releaseDaysLeft(
  date: string | null,
  now: number,
  calendar: WorkCalendar,
): number | null {
  if (!date) return null;
  return Math.round(workingDaysBetween(now, dayStart(date), calendar));
}

/** The summary row: `18 done · 3 still open`; parts with nothing left out. */
export function readinessSummary(readiness: ReleaseReadiness): string[] {
  const parts: string[] = [];
  if (readiness.done > 0) parts.push(`${readiness.done} done`);
  if (readiness.open.length > 0)
    parts.push(`${readiness.open.length} still open`);
  return parts;
}

// ── Release notes ─────────────────────────────────────────────────────

/** A line of the notes: the issue's summary, or the user's own words. */
export interface ReleaseNoteLine {
  key: string;
  text: string;
  /** Edited here: the user's words, not the summary. */
  edited: boolean;
  /** Still open in the release. */
  open?: boolean;
}

export interface ReleaseNotesGroup {
  /** The epic, or null for issues in none. */
  epic: IssueRef | null;
  title: string;
  lines: ReleaseNoteLine[];
}

/**
 * The release notes draft: the release's issues, grouped by epic (by name, those in none last), each
 * line its summary unless edited (`edits`, by key; local, never Jira).
 */
export function releaseNotes(
  readiness: ReleaseReadiness,
  issues: readonly ReadinessIssue[],
  edits: Readonly<Record<string, string>>,
): ReleaseNotesGroup[] {
  const open = new Set(readiness.open.map((row) => row.key));
  const shown = issues.filter((issue) => inRelease(issue, readiness.release));
  const groups = new Map<string, ReleaseNotesGroup>();
  for (const issue of shown) {
    const id = issue.epic?.key ?? '';
    const group = groups.get(id) ?? {
      epic: issue.epic ?? null,
      title: issue.epic?.summary ?? 'Other changes',
      lines: [],
    };
    const edit = edits[issue.key];
    group.lines.push({
      key: issue.key,
      text: edit ?? issue.summary,
      edited: edit !== undefined,
      ...(open.has(issue.key) && { open: true }),
    });
    groups.set(id, group);
  }
  for (const group of groups.values())
    group.lines.sort((a, b) =>
      a.key.localeCompare(b.key, undefined, { numeric: true }),
    );
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.epic === null) - Number(b.epic === null) ||
      a.title.localeCompare(b.title),
  );
}

/** The notes as Markdown, for the clipboard: a heading per epic, a line per issue. */
export function releaseNotesText(
  release: string,
  groups: readonly ReleaseNotesGroup[],
): string {
  const out = [`# ${release}`];
  for (const group of groups) {
    out.push('', `## ${group.title}`, '');
    for (const line of group.lines) out.push(`- ${line.text} (${line.key})`);
  }
  return `${out.join('\n')}\n`;
}

// ── Across projects ───────────────────────────────────────────────────

/**
 * The names one release goes by (`4.2`, `v4.2.0`): those of `candidates`
 * (every project's versions, the names stored issues carry) whose
 * `releaseKey` is `key`, once each, in order. What the release's JQL asks
 * for: a name Jira doesn't know would fail the whole query.
 */
export function releaseNames(
  key: string,
  candidates: Iterable<string>,
): string[] {
  const names = new Set<string>();
  for (const name of candidates) {
    const trimmed = name.trim();
    if (trimmed && releaseKey(trimmed) === key) names.add(trimmed);
  }
  return [...names].sort();
}

/** One release across the projects it's in (docs/plans/releases.md). */
export interface ReleaseAcross {
  /** `releaseKey` of its names: the page's id. */
  key: string;
  /** As most of its issues spell it; else its key's own words. */
  name: string;
  /** Each project with issues in it, by key: its own readiness, date and next. */
  projects: ReleaseReadiness[];
  /** In the release and not done, across projects. */
  open: number;
  done: number;
  total: number;
  /** The earliest and latest of its projects' dates; null: none has one. */
  first: string | null;
  last: string | null;
}

/**
 * A release across projects, from its issues (the `release:` list) and
 * each project's versions: one readiness per project, as its page counts
 * it, and the totals and dates over them.
 */
export function releaseAcross(input: {
  key: string;
  issues: readonly ReadinessIssue[];
  versions: (project: string) => readonly ReadinessVersion[];
}): ReleaseAcross {
  const mine = (issue: ReadinessIssue) =>
    issue.fixVersions.filter((name) => releaseKey(name) === input.key);
  // The spelling most of its issues use; ties to the first by name.
  const counts = new Map<string, number>();
  for (const issue of input.issues)
    for (const name of mine(issue))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  const name =
    [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]?.[0] ?? input.key.replace(/^#/, '');
  const byProject = new Map<string, ReadinessIssue[]>();
  for (const issue of input.issues) {
    if (mine(issue).length === 0) continue;
    const project = issueKeyProject(issue.key);
    byProject.set(project, [...(byProject.get(project) ?? []), issue]);
  }
  const projects = [...byProject.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([project, issues]) =>
      releaseReadiness({
        project,
        // As this project spells it, so its own version (and date) is found.
        release: mine(issues[0])[0],
        issues,
        versions: input.versions(project),
      }),
    );
  const dates = projects
    .map((p) => p.date)
    .filter((date): date is string => !!date)
    .sort();
  return {
    key: input.key,
    name,
    projects,
    open: projects.reduce((sum, p) => sum + p.open.length, 0),
    done: projects.reduce((sum, p) => sum + p.done, 0),
    total: projects.reduce((sum, p) => sum + p.total, 0),
    first: dates[0] ?? null,
    last: dates.at(-1) ?? null,
  };
}

// One for every comparison: `localeCompare` with options makes one each time.
const byNumberedName = new Intl.Collator(undefined, { numeric: true });

/** An upcoming release across projects, as Go to Release lists it. */
export interface UpcomingRelease {
  key: string;
  /** As most projects spell it. */
  name: string;
  /** The earliest of its projects' dates; null: none has one. */
  date: string | null;
  projects: string[];
  /**
   * Its line went past it and nobody marked it released: under Current,
   * its day gone or none (`standingReleases`). An issue's release only when
   * it has nothing else, and never late.
   */
  leftBehind?: true;
}

/**
 * Every project's unreleased versions merged by release (`4.2` and
 * `v4.2.0` are one), soonest first, those without a date last.
 */
export function upcomingReleases(
  versions: Readonly<
    Record<string, readonly { name: string; releaseDate?: string }[]>
  >,
): UpcomingRelease[] {
  const byKey = new Map<
    string,
    { names: Map<string, number>; dates: string[]; projects: string[] }
  >();
  for (const [project, list] of Object.entries(versions))
    for (const version of list) {
      const key = releaseKey(version.name);
      const entry = byKey.get(key) ?? {
        names: new Map<string, number>(),
        dates: [] as string[],
        projects: [] as string[],
      };
      entry.names.set(version.name, (entry.names.get(version.name) ?? 0) + 1);
      if (version.releaseDate) entry.dates.push(version.releaseDate);
      if (!entry.projects.includes(project)) entry.projects.push(project);
      byKey.set(key, entry);
    }
  return [...byKey.entries()]
    .map(([key, entry]) => ({
      key,
      name: [...entry.names.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0][0],
      date: entry.dates.sort()[0] ?? null,
      projects: entry.projects.sort(),
    }))
    .sort(
      (a, b) =>
        Number(a.date === null) - Number(b.date === null) ||
        (a.date ?? '').localeCompare(b.date ?? '') ||
        byNumberedName.compare(a.name, b.name),
    );
}

/**
 * A release's notes across projects: each project's draft, its groups
 * named after the project when there's more than one (`SHIP · Other
 * changes`).
 */
export function releaseNotesAcross(
  across: ReleaseAcross,
  notesOf: (readiness: ReleaseReadiness) => ReleaseNotesGroup[],
): ReleaseNotesGroup[] {
  const many = across.projects.length > 1;
  return across.projects.flatMap((readiness) =>
    notesOf(readiness).map((group) =>
      many
        ? { ...group, title: `${readiness.project} · ${group.title}` }
        : group,
    ),
  );
}

// ── Reopen ────────────────────────────────────────────────────────────

/**
 * Where a done issue goes back to work: the first In progress status its
 * workflow leads to (`moves`, in workflow order), else the first To do;
 * null when it leads nowhere out of done.
 */
export function reopenTarget(
  moves: readonly IssueStatus[],
  current: IssueStatus,
): IssueStatus | null {
  const out = moves.filter((status) => status.id !== current.id);
  return (
    out.find((status) => status.category === 'indeterminate') ??
    out.find((status) => status.category === 'new') ??
    null
  );
}

/**
 * Where an issue stands on its way into a release, for the release page's
 * Readiness grouping (docs/plans/screen-rework.md › Phase 3), from its
 * stored status and links alone: `blocked` (an open blocker, or a status
 * named as blocked: the epic page's Blocked column), `notStarted` (to do),
 * `review` (in review or QA, or failed QA), `progress` (the rest not done),
 * `done`.
 */
export type ReadinessSection =
  | 'blocked'
  | 'notStarted'
  | 'review'
  | 'progress'
  | 'done';

export const READINESS_SECTIONS: readonly ReadinessSection[] = [
  'blocked',
  'notStarted',
  'review',
  'progress',
  'done',
];

export function readinessSection(
  issue: Pick<Issue, 'status' | 'blockedBy'>,
): ReadinessSection {
  if (issue.status.category === 'done') return 'done';
  if (
    (issue.blockedBy?.length ?? 0) > 0 ||
    columnOf(issue.status, EPIC_COLUMNS)?.id === 'blocked'
  )
    return 'blocked';
  if (issue.status.category === 'new') return 'notStarted';
  const kind = statusKind(issue.status);
  return kind === 'inReview' || kind === 'inQA' || kind === 'failedQA'
    ? 'review'
    : 'progress';
}
