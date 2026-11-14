// A project's bugs as Jira and git record them (a project page's Bugs view,
// MCP `bug_hotspots` and `bounce_backs`): product knowledge's log (issues,
// changelogs, versions, commits with their files) and the stored issues'
// created times. Functions of what's stored alone, so the read worker
// answers them too (WORKER_QUERIES). The log is read once per change to it.

import {
  bounceBack,
  bugHotspots,
  bugRange,
  bugsByComponent,
  byLatestBounce,
  isBugType,
  isDoneName,
  type BounceBackRow,
  type BugRangeKind,
  type FixCommit,
  type StatusMove,
} from '../../shared/bug-evidence';
import { issueKeysIn } from '../../shared/issue-key';
import { dayStart, releaseName } from '../../shared/knowledge/releases';
import type {
  ItemKind,
  JiraChangelogContent,
  JiraIssueContent,
  SourceItem,
} from '../../shared/knowledge/types';
import type { Database } from '../db/database';
import type { IssueRepository } from '../db/issues';
import type { KnowledgeRepository } from '../db/knowledge';
import type { Queries } from './queries';

export type BugQueryName = 'bugHotspots' | 'bounceBacks';

/** The log's items these read. */
const KINDS: readonly ItemKind[] = [
  'jira.issue',
  'jira.changelog',
  'jira.version',
  'git.commit',
];

/** The log, as the bug reads use it. */
interface BugLog {
  issues: Map<string, JiraIssueContent>;
  /** Status moves per issue, oldest first. */
  moves: Map<string, StatusMove[]>;
  /** What each status name means, as issues now in it say. */
  categories: Map<string, string>;
  /** Released versions per project, with when. */
  releases: Map<string, { name: string; at: number }[]>;
  /** Commits naming a known issue. */
  commits: FixCommit[];
}

function readLog(items: readonly SourceItem[]): BugLog {
  const issues = new Map<string, JiraIssueContent>();
  const changelogs: JiraChangelogContent[] = [];
  const releases = new Map<string, { name: string; at: number }[]>();
  for (const item of items) {
    if (item.kind === 'jira.issue') issues.set(item.content.key, item.content);
    else if (item.kind === 'jira.changelog') changelogs.push(item.content);
    else if (item.kind === 'jira.version') {
      const { project, name, released, releaseDate } = item.content;
      if (!released || !releaseDate) continue;
      const list = releases.get(project) ?? [];
      list.push({ name: releaseName(name), at: dayStart(releaseDate) });
      releases.set(project, list);
    }
  }
  const categories = new Map<string, string>();
  for (const issue of issues.values())
    categories.set(issue.status.name.toLowerCase(), issue.status.category);
  const moves = new Map<string, StatusMove[]>();
  for (const changelog of changelogs) {
    moves.set(
      changelog.issueKey,
      changelog.entries
        .filter((entry) => entry.field === 'status')
        .map(({ at, from, to }) => ({ at, from, to }))
        .sort((a, b) => a.at - b.at),
    );
  }
  const commits: FixCommit[] = [];
  for (const item of items) {
    if (item.kind !== 'git.commit') continue;
    const { repo, sha, subject, body, files } = item.content;
    const keys = issueKeysIn(`${subject}\n${body}`).filter((key) =>
      issues.has(key),
    );
    if (keys.length === 0) continue;
    commits.push({
      repo,
      sha,
      at: item.occurredAt,
      keys,
      files: files.map((file) => file.path),
    });
  }
  return { issues, moves, categories, releases, commits };
}

export function createBugQueries(deps: {
  /** Product knowledge's log (relay.db). */
  log: Pick<KnowledgeRepository, 'latestItemsOfKind'>;
  /** Changes whenever the log does: its read is kept until then. */
  stamp: () => string;
  issues: Pick<IssueRepository, 'byKeys'>;
  now: () => number;
}): Pick<Queries, BugQueryName> {
  let cached: { stamp: string; log: BugLog } | null = null;
  const current = () => {
    const stamp = deps.stamp();
    if (cached?.stamp !== stamp) {
      cached = { stamp, log: readLog(deps.log.latestItemsOfKind(KINDS)) };
    }
    return cached.log;
  };

  /** The project's last release by now, and the range it gives. */
  const rangeOf = (log: BugLog, projectKey: string, kind: BugRangeKind) => {
    const now = deps.now();
    const last =
      (log.releases.get(projectKey) ?? [])
        .filter((release) => release.at <= now)
        .sort((a, b) => b.at - a.at)[0] ?? null;
    return {
      range: bugRange(kind, now, last),
      lastRelease: last?.name ?? null,
    };
  };

  const isDone = (log: BugLog) => (name: string | null) =>
    isDoneName(name, log.categories);

  const inProject = (log: BugLog, projectKey: string) =>
    [...log.issues.values()].filter((issue) => issue.project === projectKey);

  return {
    bugHotspots: ({ projectKey, range: kind = '90d' }) => {
      const log = current();
      const { range, lastRelease } = rangeOf(log, projectKey, kind);
      const bugs = inProject(log, projectKey).filter((issue) =>
        isBugType(issue.issueType),
      );
      const bugKeys = new Set(bugs.map((bug) => bug.key));
      const created = deps.issues.byKeys([...bugKeys]);
      const files = bugHotspots(
        log.commits,
        (key) => bugKeys.has(key),
        range.from,
      );
      const components = bugsByComponent(
        bugs.flatMap((bug) => {
          const stored = created.get(bug.key);
          if (!stored) return [];
          return [
            {
              key: bug.key,
              components: bug.components,
              createdAt: stored.createdAt,
              reopened:
                bounceBack(bug.key, log.moves.get(bug.key) ?? [], isDone(log))
                  ?.reopened ?? 0,
            },
          ];
        }),
        range.from,
      );
      return {
        data: { range, lastRelease, files, components },
        syncedAt: null,
      };
    },
    bounceBacks: ({ projectKey, range: kind = '90d' }) => {
      const log = current();
      const { range, lastRelease } = rangeOf(log, projectKey, kind);
      const issues = inProject(log, projectKey)
        .flatMap((issue): BounceBackRow[] => {
          const found = bounceBack(
            issue.key,
            log.moves.get(issue.key) ?? [],
            isDone(log),
            range.from,
          );
          return found
            ? [
                {
                  ...found,
                  summary: issue.summary,
                  type: issue.issueType,
                  status: issue.status,
                },
              ]
            : [];
        })
        .sort(byLatestBounce);
      return { data: { range, lastRelease, issues }, syncedAt: null };
    },
  };
}

/**
 * Changes whenever product knowledge's log does (an item appended or
 * replaced): what the bug reads cache by.
 */
export function knowledgeLogStamp(db: Database): () => string {
  const select = db.prepare(
    'SELECT COUNT(*) AS n, MAX(rowid) AS last FROM knowledge_items',
  );
  return () => {
    const row = select.get() as { n: number; last: number | null };
    return `${row.n}:${row.last ?? 0}`;
  };
}
