// Release readiness (the evidence mocks' board 2): for a release (a Jira
// fix version), what is still open, what Jira calls done but its git tag
// doesn't hold, and what the tag holds that the release doesn't list; and
// the release notes drafted from it. Pure: the read worker, MCP, rules and
// tests decide it alike, from stored issues, versions, commits and refs.
//
// Evidence only: an issue is "not in the tag" only when some commit names
// it; one no commit names (done outside code, or under another key) isn't
// listed. With no tag for the release, the tag groups stay empty.

import { dayStart, workingDaysBetween, type WorkCalendar } from './calendar';
import type { IssueRef, IssueStatus } from './data/models';
import type { Evidence } from './evidence';
import { formatAgo } from './format';
import {
  doneNotMerged,
  issueBranches,
  mergedNotMoved,
  unmergedText,
  unmergedWork,
  type IssueBranch,
  type MainlineCommit,
} from './git-branches';
import { issueKeysIn } from './issue-key';
import { compareReleaseNames, releaseName } from './knowledge/releases-names';
import type { GitRefsContent } from './knowledge/types';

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

/** A default-branch commit of a linked repository. */
export interface ReadinessCommit {
  repo: string;
  sha: string;
  subject: string;
  body: string;
  /** Committed (epoch ms). */
  at: number;
  /** The first release tag holding it; null: none yet. */
  firstTag: string | null;
}

export interface ReadinessInput {
  project: string;
  /** The release as Jira names it (`4.2`). */
  release: string;
  /** The project's issues, and any other a tag's commit names. */
  issues: readonly ReadinessIssue[];
  /** The project's versions. */
  versions: readonly ReadinessVersion[];
  /** Default-branch commits (those naming keys are enough). */
  commits: readonly ReadinessCommit[];
  /** The repositories' branches and release candidates. */
  refs: readonly GitRefsContent[];
  now: number;
  /** `releaseIndex(commits, refs)`, when already built. */
  index?: ReleaseIndex;
}

/** One issue the release should look at, with why. */
export interface ReadinessRow {
  key: string;
  summary: string;
  status: IssueStatus;
  fixVersions: string[];
  evidence: Evidence;
  /** The unmerged branch its work is on (Reopen is offered). */
  branch?: { repo: string; name: string };
}

/** The tag a release is checked against, in one repository. */
export interface ReleaseTag {
  repo: string;
  /** `v4.2.0`, or the newest candidate `v4.2.0-rc1` while it isn't tagged. */
  name: string;
}

export interface ReleaseReadiness {
  project: string;
  release: string;
  /** `YYYY-MM-DD`, when the version has one. */
  date: string | null;
  released: boolean;
  /** The tags its issues are looked for in; none: no tag yet. */
  tags: ReleaseTag[];
  /** The release after it, for Move to next; null: none. */
  next: string | null;
  /** In the release and not done. */
  open: ReadinessRow[];
  /** Done in Jira, but no commit naming it is in the tag. */
  notInTag: ReadinessRow[];
  /** Named by a commit in the tag, but its release is another (or none). */
  notInRelease: ReadinessRow[];
  /** Done and named by a commit in the tag. */
  inTag: number;
  /** Done, and no commit names it anywhere. */
  noCode: number;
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

const short = (sha: string) => sha.slice(0, 7);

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

/**
 * The tags a release is checked against, each with the commits it holds:
 * per repository, its release tag (the commits it first holds), else the
 * newest candidate of it.
 */
export function releaseTags(
  release: string,
  commits: readonly ReadinessCommit[],
  refs: readonly GitRefsContent[],
): { tag: ReleaseTag; commits: Set<string> }[] {
  const tagged = new Map<string, { tag: ReleaseTag; commits: Set<string> }>();
  for (const commit of commits) {
    if (!commit.firstTag || !sameRelease(commit.firstTag, release)) continue;
    const entry = tagged.get(commit.repo) ?? {
      tag: { repo: commit.repo, name: commit.firstTag },
      commits: new Set<string>(),
    };
    entry.commits.add(commit.sha);
    tagged.set(commit.repo, entry);
  }
  for (const repo of refs) {
    if (tagged.has(repo.repo)) continue;
    const candidate = repo.candidates
      .filter((c) => sameRelease(c.release, release))
      .sort((a, b) => b.at - a.at)[0];
    if (candidate)
      tagged.set(repo.repo, {
        tag: { repo: repo.repo, name: candidate.name },
        commits: new Set(candidate.commits),
      });
  }
  return [...tagged.values()].sort((a, b) =>
    a.tag.repo.localeCompare(b.tag.repo),
  );
}

/** Commits by the keys they name. */
function commitsByKey(commits: readonly ReadinessCommit[]) {
  const byKey = new Map<string, ReadinessCommit[]>();
  for (const commit of commits)
    for (const key of issueKeysIn(`${commit.subject}\n${commit.body}`)) {
      const list = byKey.get(key);
      if (list) list.push(commit);
      else byKey.set(key, [commit]);
    }
  return byKey;
}

/**
 * What every release's readiness reads from git, whatever the release: the
 * commits by the keys they name, and the branches with whether each is
 * merged. A function of the log alone, so it's built once per log state
 * (`cachedReleaseLog`) and handed in, not rebuilt for each release.
 */
export interface ReleaseIndex {
  byKey: ReadonlyMap<string, readonly ReadinessCommit[]>;
  branches: readonly IssueBranch[];
}

export function releaseIndex(
  commits: readonly ReadinessCommit[],
  refs: readonly GitRefsContent[],
): ReleaseIndex {
  const byRepo = new Map<string, MainlineCommit[]>();
  for (const commit of commits) {
    const list = byRepo.get(commit.repo) ?? [];
    list.push({
      sha: commit.sha,
      message: `${commit.subject}\n${commit.body}`,
      at: commit.at,
    });
    byRepo.set(commit.repo, list);
  }
  return {
    byKey: commitsByKey(commits),
    branches: issueBranches(refs, (repo) => byRepo.get(repo) ?? []),
  };
}

const tagList = (tags: readonly ReleaseTag[]) =>
  tags.map((tag) => tag.name).join(', ');

/** The release's readiness, from what is stored. */
export function releaseReadiness(input: ReadinessInput): ReleaseReadiness {
  const { release, issues, commits, refs, now } = input;
  const version = input.versions.find((v) => sameRelease(v.name, release));
  const tags = releaseTags(release, commits, refs);
  const inTag = (commit: ReadinessCommit) =>
    tags.some(
      (entry) =>
        entry.tag.repo === commit.repo && entry.commits.has(commit.sha),
    );
  const { byKey, branches } = input.index ?? releaseIndex(commits, refs);

  const row = (
    issue: ReadinessIssue,
    evidence: Evidence,
    branch?: ReadinessRow['branch'],
  ): ReadinessRow => ({
    key: issue.key,
    summary: issue.summary,
    status: issue.status,
    fixVersions: issue.fixVersions,
    evidence,
    ...(branch && { branch }),
  });

  const listed = issues.filter((issue) => inRelease(issue, release));
  const open: ReadinessRow[] = [];
  const notInTag: ReadinessRow[] = [];
  let shipped = 0;
  let noCode = 0;
  for (const issue of listed) {
    const own = byKey.get(issue.key) ?? [];
    const work = unmergedWork(issue.key, branches);
    if (issue.status.category !== 'done') {
      const last = own.reduce<ReadinessCommit | null>(
        (latest, c) => (!latest || c.at > latest.at ? c : latest),
        null,
      );
      const said = last
        ? `last commit ${formatAgo(last.at, now)}`
        : work
          ? `work on ${work.entry.branch.name}, not merged`
          : 'no commit names it yet';
      open.push(
        row(issue, {
          text: `${issue.status.name} · ${said}`,
          keys: [issue.key],
          ...(last && { commits: [short(last.sha)] }),
        }),
      );
      continue;
    }
    if (own.some(inTag)) {
      shipped++;
      continue;
    }
    if (tags.length === 0) {
      // Nothing to check against: neither listed nor counted as shipped.
      if (own.length === 0 && !work) noCode++;
      continue;
    }
    if (work) {
      notInTag.push(
        row(
          issue,
          {
            text: unmergedText(work),
            keys: [issue.key],
            commits: work.commits.map(short),
          },
          { repo: work.entry.repo, name: work.entry.branch.name },
        ),
      );
    } else if (own.length > 0) {
      const last = own.reduce((a, b) => (b.at > a.at ? b : a));
      notInTag.push(
        row(issue, {
          text: `Its last commit ${short(last.sha)} “${last.subject}” is in ${last.repo} after ${tagList(tags.map((entry) => entry.tag))}.`,
          keys: [issue.key],
          commits: own.map((c) => short(c.sha)),
        }),
      );
    } else noCode++;
  }

  const known = new Map(issues.map((issue) => [issue.key, issue]));
  const notInRelease: ReadinessRow[] = [];
  const seen = new Set<string>();
  for (const commit of commits) {
    if (!inTag(commit)) continue;
    for (const key of issueKeysIn(`${commit.subject}\n${commit.body}`)) {
      const issue = known.get(key);
      if (!issue || seen.has(key) || inRelease(issue, release)) continue;
      seen.add(key);
      const tag = tags.find((entry) => entry.tag.repo === commit.repo)!.tag;
      const theirs =
        issue.fixVersions.length > 0
          ? `its release is ${issue.fixVersions.join(', ')}`
          : 'it has no release';
      notInRelease.push(
        row(issue, {
          text: `Commit ${short(commit.sha)} “${commit.subject}” is in ${tag.name}; ${theirs}.`,
          keys: [key],
          commits: [short(commit.sha)],
        }),
      );
    }
  }

  const byKeyOrder = (a: ReadinessRow, b: ReadinessRow) =>
    a.key.localeCompare(b.key, undefined, { numeric: true });
  return {
    project: input.project,
    release,
    date: version?.date ?? null,
    released: version?.released ?? false,
    tags: tags.map((entry) => entry.tag),
    next: nextRelease(release, input.versions, issues),
    open: open.sort(byKeyOrder),
    notInTag: notInTag.sort(byKeyOrder),
    notInRelease: notInRelease.sort(byKeyOrder),
    inTag: shipped,
    noCode,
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

/** Whether the release has anything to look at: open items or mismatches. */
export const releaseAtRisk = (readiness: ReleaseReadiness) =>
  readiness.open.length +
    readiness.notInTag.length +
    readiness.notInRelease.length >
  0;

/** Every row of the readiness, by key: what each issue is flagged for. */
export function readinessRows(readiness: ReleaseReadiness) {
  return new Map(
    [
      ...readiness.open.map((row) => ({ row, group: 'open' as const })),
      ...readiness.notInTag.map((row) => ({ row, group: 'notInTag' as const })),
      ...readiness.notInRelease.map((row) => ({
        row,
        group: 'notInRelease' as const,
      })),
    ].map((entry) => [entry.row.key, entry]),
  );
}

export type ReadinessGroup = 'open' | 'notInTag' | 'notInRelease';

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * The summary row: `18 done and in the tag · 3 still open · 2 done, not in
 * the tag · 1 in the tag, not in the release`; parts with nothing left out.
 */
export function readinessSummary(readiness: ReleaseReadiness): string[] {
  const parts: string[] = [];
  if (readiness.inTag > 0) parts.push(`${readiness.inTag} done and in the tag`);
  if (readiness.open.length > 0)
    parts.push(`${readiness.open.length} still open`);
  if (readiness.notInTag.length > 0)
    parts.push(`${readiness.notInTag.length} done, not in the tag`);
  if (readiness.notInRelease.length > 0)
    parts.push(
      `${readiness.notInRelease.length} in the tag, not in the release`,
    );
  if (readiness.noCode > 0)
    parts.push(plural(readiness.noCode, 'done, no commit', 'done, no commits'));
  return parts;
}

// ── Release notes ─────────────────────────────────────────────────────

/** A line of the notes: the issue's summary, or the user's own words. */
export interface ReleaseNoteLine {
  key: string;
  text: string;
  /** Edited here: the user's words, not the summary. */
  edited: boolean;
  /** What readiness says of it, if anything. */
  flag?: ReadinessGroup;
}

export interface ReleaseNotesGroup {
  /** The epic, or null for issues in none. */
  epic: IssueRef | null;
  title: string;
  lines: ReleaseNoteLine[];
}

/**
 * The release notes draft: the release's issues and those its tag ships
 * though not listed, grouped by epic (by name, those in none last), each
 * line its summary unless edited (`edits`, by key; local, never Jira).
 */
export function releaseNotes(
  readiness: ReleaseReadiness,
  issues: readonly ReadinessIssue[],
  edits: Readonly<Record<string, string>>,
): ReleaseNotesGroup[] {
  const flags = readinessRows(readiness);
  const shown = issues.filter(
    (issue) =>
      inRelease(issue, readiness.release) ||
      flags.get(issue.key)?.group === 'notInRelease',
  );
  const groups = new Map<string, ReleaseNotesGroup>();
  for (const issue of shown) {
    const id = issue.epic?.key ?? '';
    const group = groups.get(id) ?? {
      epic: issue.epic ?? null,
      title: issue.epic?.summary ?? 'Other changes',
      lines: [],
    };
    const edit = edits[issue.key];
    const flag = flags.get(issue.key)?.group;
    group.lines.push({
      key: issue.key,
      text: edit ?? issue.summary,
      edited: edit !== undefined,
      ...(flag && { flag }),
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

// ── Per issue, for rule conditions ────────────────────────────────────

/** What git and the releases prove about one issue, for rules. */
export interface IssueEvidence {
  /** The nearest release it's flagged in, with the working days left. */
  release?: { name: string; daysLeft: number; evidence: Evidence };
  /** A branch named for it is merged while it's in progress. */
  mergedNotMoved?: Evidence;
  /** Done, with its commits on a branch that isn't merged. */
  doneNotMerged?: Evidence;
}

/**
 * The evidence for each issue (by key): for every unreleased dated version
 * of their projects, the issues its readiness flags (still open, done but
 * not in the tag, in the tag but not in it); and the branch checks.
 */
export function issuesEvidence(input: {
  issues: readonly (ReadinessIssue & { projectKey: string })[];
  versions: ReadonlyMap<string, readonly ReadinessVersion[]>;
  commits: readonly ReadinessCommit[];
  refs: readonly GitRefsContent[];
  now: number;
  calendar: WorkCalendar;
  /** `releaseIndex(commits, refs)`, when already built. */
  index?: ReleaseIndex;
}): Map<string, IssueEvidence> {
  const { issues, commits, refs, now, calendar } = input;
  const index = input.index ?? releaseIndex(commits, refs);
  const found = new Map<string, IssueEvidence>();
  const of = (key: string) => {
    const entry = found.get(key) ?? {};
    found.set(key, entry);
    return entry;
  };
  // A release none of these issues is in and no tag or candidate names
  // flags nothing: skipped without reading its readiness.
  const named = new Set(
    issues.flatMap((issue) => issue.fixVersions.map(releaseKey)),
  );
  for (const commit of commits)
    if (commit.firstTag) named.add(releaseKey(commit.firstTag));
  for (const repo of refs)
    for (const candidate of repo.candidates)
      named.add(releaseKey(candidate.release));
  const projects = new Set(issues.map((issue) => issue.projectKey));
  for (const project of projects) {
    for (const version of input.versions.get(project) ?? []) {
      if (version.released || !version.date) continue;
      if (!named.has(releaseKey(version.name))) continue;
      const readiness = releaseReadiness({
        project,
        release: version.name,
        issues,
        versions: input.versions.get(project) ?? [],
        commits,
        refs,
        now,
        index,
      });
      const daysLeft = releaseDaysLeft(version.date, now, calendar) ?? 0;
      for (const { row } of readinessRows(readiness).values()) {
        const entry = of(row.key);
        if (entry.release && entry.release.daysLeft <= daysLeft) continue;
        entry.release = {
          name: version.name,
          daysLeft,
          evidence: row.evidence,
        };
      }
    }
  }
  const { branches } = index;
  if (branches.length > 0) {
    for (const issue of issues) {
      const merged = mergedNotMoved(issue, branches);
      if (merged) of(issue.key).mergedNotMoved = merged;
      const done = doneNotMerged(issue, branches);
      if (done) of(issue.key).doneNotMerged = done;
    }
  }
  return found;
}
