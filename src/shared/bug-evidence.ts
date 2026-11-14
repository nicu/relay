// Bugs, as Jira and git record them (board 6, a project's Bugs view; MCP
// `bug_hotspots`, `bounce_backs`; the Bounce-back rule condition). Counts
// only: a commit is a bug fix when its message names a Bug, a bug was
// reopened when its status moved from done back to not done, and an issue
// bounces when it moves between the same two statuses again and again.
// Nothing is read from wording. Pure, so main, the read worker, MCP and the
// rules decide them the same way.

import type { Evidence } from './evidence';
import { plural } from './format';

const DAY = 86_400_000;

/** How far back the Bugs view counts. */
export type BugRangeKind = '30d' | '90d' | 'release';

export const BUG_RANGES: readonly BugRangeKind[] = ['30d', '90d', 'release'];

export interface BugRange {
  kind: BugRangeKind;
  /** Counted from (epoch ms). */
  from: number;
  /** `last 90 days`, `since 4.1.0`. */
  label: string;
  /** Since this release (`release` with one released). */
  release?: string;
}

/**
 * The range counted: the last 30 or 90 days, or since the project's last
 * release. With no release yet, since a release reads as the last 90 days.
 */
export function bugRange(
  kind: BugRangeKind,
  now: number,
  lastRelease: { name: string; at: number } | null,
): BugRange {
  if (kind === 'release' && lastRelease) {
    return {
      kind,
      from: lastRelease.at,
      label: `since ${lastRelease.name}`,
      release: lastRelease.name,
    };
  }
  const days = kind === '30d' ? 30 : 90;
  return {
    kind,
    // Whole days (UTC), so the same day reads the same range.
    from: Math.floor(now / DAY) * DAY - days * DAY,
    label:
      kind === 'release'
        ? `last ${days} days, no release yet`
        : `last ${days} days`,
  };
}

/** The range switch's words. */
export function bugRangeTitle(
  kind: BugRangeKind,
  lastRelease: string | null,
): string {
  if (kind === '30d') return '30 days';
  if (kind === '90d') return '90 days';
  return lastRelease ? `Since ${lastRelease}` : 'Since release';
}

/** Jira's issue types that are bugs. */
export const isBugType = (type: string) => /^(bug|defect)$/i.test(type.trim());

/** Status names that mean done, where no issue shows a name's category. */
const DONE_NAME =
  /\b(?:done|closed|resolved|released|complete[d]?|shipped|fixed)\b/i;

/**
 * Whether a status name means done: its category as stored issues show it,
 * else its name.
 */
export function isDoneName(
  name: string | null | undefined,
  categories: ReadonlyMap<string, string>,
): boolean {
  if (!name) return false;
  const category = categories.get(name.trim().toLowerCase());
  return category ? category === 'done' : DONE_NAME.test(name);
}

// ── Where bug fixes land ──────────────────────────────────────────────

/** A commit as the hot spots read it. */
export interface FixCommit {
  repo: string;
  sha: string;
  at: number;
  files: readonly string[];
  /** The issues its message names. */
  keys: readonly string[];
}

/** One file bug fixes changed. */
export interface FileHotspot {
  repo: string;
  path: string;
  /** The bugs whose commits changed it, by key. */
  bugs: string[];
  /** Those commits, newest first. */
  commits: string[];
  evidence: Evidence;
}

/** A file shows once this many bugs' fixes changed it: one is no pattern. */
export const MIN_BUGS = 2;

/** Most files the hot spots list. */
export const HOTSPOT_FILES = 10;

/**
 * Files changed by commits that name a Bug, since `from`, most bugs first
 * (then most commits, then path). A file only one bug's fixes changed
 * isn't listed.
 */
export function bugHotspots(
  commits: readonly FixCommit[],
  isBug: (key: string) => boolean,
  from: number,
  limit = HOTSPOT_FILES,
): FileHotspot[] {
  const files = new Map<
    string,
    { repo: string; path: string; bugs: Set<string>; commits: FixCommit[] }
  >();
  for (const commit of commits) {
    if (commit.at < from) continue;
    const bugs = commit.keys.filter(isBug);
    if (bugs.length === 0) continue;
    for (const path of new Set(commit.files)) {
      const id = `${commit.repo}|${path}`;
      let file = files.get(id);
      if (!file) {
        file = { repo: commit.repo, path, bugs: new Set(), commits: [] };
        files.set(id, file);
      }
      for (const key of bugs) file.bugs.add(key);
      if (!file.commits.includes(commit)) file.commits.push(commit);
    }
  }
  return [...files.values()]
    .filter((file) => file.bugs.size >= MIN_BUGS)
    .map((file): FileHotspot => {
      const bugs = [...file.bugs].sort(byKey);
      const commits = [...file.commits]
        .sort((a, b) => b.at - a.at || compare(a.sha, b.sha))
        .map((commit) => commit.sha);
      return {
        repo: file.repo,
        path: file.path,
        bugs,
        commits,
        evidence: {
          text: `${plural(bugs.length, 'bug')}, ${plural(commits.length, 'commit')}`,
          keys: bugs,
          commits,
          files: [file.path],
        },
      };
    })
    .sort(
      (a, b) =>
        b.bugs.length - a.bugs.length ||
        b.commits.length - a.commits.length ||
        compare(`${a.repo}|${a.path}`, `${b.repo}|${b.path}`),
    )
    .slice(0, limit);
}

// ── By component ──────────────────────────────────────────────────────

/** A bug as By component reads it. */
export interface StoredBug {
  key: string;
  components: readonly string[];
  /** When it was created (epoch ms). */
  createdAt: number;
  /** Times it was reopened (`bounceBack`'s). */
  reopened: number;
}

/** Bugs created in one component, and how many were reopened. */
export interface ComponentBugs {
  name: string;
  /** Created since the range's start. */
  created: number;
  /** Of those, reopened at least once. */
  reopened: number;
  evidence: Evidence;
}

/** A bug with no component is counted under this. */
export const NO_COMPONENT = 'No component';

/**
 * Bugs created since `from`, per component (one bug in two components
 * counts in each), most first; how many of them were reopened.
 */
export function bugsByComponent(
  bugs: readonly StoredBug[],
  from: number,
): ComponentBugs[] {
  const byName = new Map<string, { keys: string[]; reopened: number }>();
  for (const bug of bugs) {
    if (bug.createdAt < from) continue;
    const names = bug.components.length ? bug.components : [NO_COMPONENT];
    for (const name of new Set(names)) {
      const one = byName.get(name) ?? { keys: [], reopened: 0 };
      one.keys.push(bug.key);
      if (bug.reopened > 0) one.reopened++;
      byName.set(name, one);
    }
  }
  return [...byName.entries()]
    .map(([name, { keys, reopened }]): ComponentBugs => {
      const sorted = keys.sort(byKey);
      return {
        name,
        created: sorted.length,
        reopened,
        evidence: {
          text: `${plural(sorted.length, 'bug')}, ${reopened} reopened`,
          keys: sorted,
        },
      };
    })
    .sort(
      (a, b) =>
        b.created - a.created ||
        // No component last among equals.
        Number(a.name === NO_COMPONENT) - Number(b.name === NO_COMPONENT) ||
        b.reopened - a.reopened ||
        compare(a.name, b.name),
    );
}

// ── Bounce-backs ──────────────────────────────────────────────────────

/** One status move, from the stored changelog or history. */
export interface StatusMove {
  at: number;
  from: string | null;
  to: string | null;
}

/** Two statuses an issue moved between, and how often (either way). */
export interface StatusPair {
  from: string;
  to: string;
  times: number;
}

export interface BounceBack {
  key: string;
  /** Moves from done back to not done. */
  reopened: number;
  /** Pairs moved between `BOUNCE_MOVES` times or more, most first. */
  pairs: StatusPair[];
  /** The last move that counted. */
  lastAt: number;
  evidence: Evidence;
}

/** Moves between the same two statuses that make a bounce. */
export const BOUNCE_MOVES = 3;

/** `2×`. */
const times = (n: number) => `${n}×`;

/**
 * Whether an issue bounced since `from`: it was reopened (done back to not
 * done), or it moved between the same two statuses `BOUNCE_MOVES` times or
 * more, either way. Null when neither.
 */
export function bounceBack(
  key: string,
  moves: readonly StatusMove[],
  isDone: (name: string | null) => boolean,
  from = 0,
): BounceBack | null {
  const counted = moves
    .filter((move) => move.at >= from && move.from !== move.to)
    .sort((a, b) => a.at - b.at);
  let reopened = 0;
  let lastAt = 0;
  const pairs = new Map<string, StatusPair & { lastAt: number }>();
  for (const move of counted) {
    if (isDone(move.from) && !isDone(move.to)) {
      reopened++;
      lastAt = Math.max(lastAt, move.at);
    }
    if (!move.from || !move.to) continue;
    const id = [move.from, move.to]
      .map((name) => name.toLowerCase())
      .sort()
      .join('\u0000');
    const pair = pairs.get(id) ?? {
      from: move.from,
      to: move.to,
      times: 0,
      lastAt: 0,
    };
    pair.times++;
    pair.lastAt = move.at;
    pairs.set(id, pair);
  }
  const bounced = [...pairs.values()]
    .filter((pair) => pair.times >= BOUNCE_MOVES)
    .sort((a, b) => b.times - a.times || b.lastAt - a.lastAt);
  if (reopened === 0 && bounced.length === 0) return null;
  for (const pair of bounced) lastAt = Math.max(lastAt, pair.lastAt);
  const parts = [
    ...(reopened > 0 ? [`Reopened ${times(reopened)}`] : []),
    ...bounced.map((pair) => `${pair.from} ↔ ${pair.to} ${times(pair.times)}`),
  ];
  return {
    key,
    reopened,
    pairs: bounced.map(({ from: a, to: b, times: n }) => ({
      from: a,
      to: b,
      times: n,
    })),
    lastAt,
    evidence: { text: parts.join(' · '), keys: [key] },
  };
}

/** Bounce-backs, the latest first. */
export const byLatestBounce = (a: BounceBack, b: BounceBack) =>
  b.lastAt - a.lastAt || byKey(a.key, b.key);

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** `NW-9` before `NW-10`; then by project. */
export function byKey(a: string, b: string) {
  const [pa, na] = a.split('-');
  const [pb, nb] = b.split('-');
  return compare(pa, pb) || Number(na) - Number(nb) || compare(a, b);
}

// ── Reads (queries `bugHotspots`, `bounceBacks`) ──────────────────────

/** A project's bug hot spots over a range (the Bugs view's two cards). */
export interface BugHotspots {
  range: BugRange;
  /** The project's last release, when one is released. */
  lastRelease: string | null;
  files: FileHotspot[];
  components: ComponentBugs[];
}

/** A bounce-back with what a row shows of its issue. */
export interface BounceBackRow extends BounceBack {
  summary: string;
  type: string;
  status: { name: string; category: 'new' | 'indeterminate' | 'done' };
}

/** A project's bounce-backs over a range, the latest first. */
export interface BounceBacks {
  range: BugRange;
  lastRelease: string | null;
  issues: BounceBackRow[];
}
