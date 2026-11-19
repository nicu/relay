// Release readiness (the evidence mocks' board 2): for a release (a Jira
// fix version), what is still open; and the release notes drafted from it.
// Pure: the read worker, MCP and tests decide it alike, from stored issues
// and versions.

import { dayStart, workingDaysBetween, type WorkCalendar } from './calendar';
import type { IssueRef, IssueStatus } from './data/models';
import type { Evidence } from './evidence';
import { compareReleaseNames, releaseName } from './release-names';

/** An issue as readiness reads it. */
export interface ReadinessIssue {
  key: string;
  summary: string;
  status: IssueStatus;
  fixVersions: string[];
  epic?: IssueRef;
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
export interface ReadinessRow {
  key: string;
  summary: string;
  status: IssueStatus;
  fixVersions: string[];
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
 * The unreleased release after `release`: the project's versions by date
 * then number, else the fix versions its issues carry, by number.
 */
export function nextRelease(
  release: string,
  versions: readonly ReadinessVersion[],
  issues: readonly { fixVersions: readonly string[] }[] = [],
): string | null {
  const planned = byPlan(versions);
  const at = planned.findIndex((v) => sameRelease(v.name, release));
  if (at >= 0) {
    return planned.slice(at + 1).find((v) => !v.released)?.name ?? null;
  }
  const mine = releaseName(release);
  if (!mine) return null;
  const later = [
    ...new Set([
      ...versions.filter((v) => !v.released).map((v) => v.name),
      ...issues.flatMap((issue) => issue.fixVersions),
    ]),
  ].filter((name) => {
    const theirs = releaseName(name);
    return theirs !== null && compareReleaseNames(theirs, mine) > 0;
  });
  return (
    later.sort((a, b) =>
      compareReleaseNames(releaseName(a)!, releaseName(b)!),
    )[0] ?? null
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
