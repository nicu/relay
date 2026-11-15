// Release readiness's read (shared/release-readiness.ts): a project's
// issues as its page counts them, its Jira versions, the linked
// repositories' default-branch commits and refs from the knowledge log, and
// the notes as edited here. A function of what's stored alone, so the read
// worker answers it too (WORKER_QUERIES).

import type { Issue } from '../../shared/data/models';
import type {
  QueryParams,
  ReleaseReadinessPage,
} from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { issueKeysIn } from '../../shared/issue-key';
import type { GitRefsContent, SourceItem } from '../../shared/knowledge/types';
import {
  releaseNotes,
  releaseIndex,
  releaseReadiness,
  sameRelease,
  type ReadinessCommit,
  type ReadinessIssue,
  type ReadinessVersion,
  type ReleaseIndex,
} from '../../shared/release-readiness';
import type { KnowledgeRepository } from '../db/knowledge';
import type { ReleaseNotesRepository } from '../db/release-notes';
import type { Queries } from './queries';

/** What the log says of git and versions, read once per log state. */
export interface ReleaseLog {
  /** Default-branch commits naming a key. */
  commits: ReadinessCommit[];
  refs: GitRefsContent[];
  /** Versions by project. */
  versions: Map<string, ReadinessVersion[]>;
  /** The commits by key and the branches, built once (`releaseIndex`). */
  index: ReleaseIndex;
}

/** Git and versions from the log's items. */
export function releaseLog(items: readonly SourceItem[]): ReleaseLog {
  const commits: ReadinessCommit[] = [];
  const refs: GitRefsContent[] = [];
  const versions = new Map<string, ReadinessVersion[]>();
  for (const item of items) {
    if (item.kind === 'git.commit') {
      const { repo, sha, subject, body, firstTag, mainline } = item.content;
      if (!mainline || issueKeysIn(`${subject}\n${body}`).length === 0)
        continue;
      commits.push({ repo, sha, subject, body, at: item.occurredAt, firstTag });
    } else if (item.kind === 'git.refs') refs.push(item.content);
    else if (item.kind === 'jira.version') {
      const { project, name, releaseDate, released } = item.content;
      versions.set(project, [
        ...(versions.get(project) ?? []),
        { name, date: releaseDate, released },
      ]);
    }
  }
  return { commits, refs, versions, index: releaseIndex(commits, refs) };
}

/** The log's git and versions, read again only when the log changed. */
export function cachedReleaseLog(
  log: Pick<KnowledgeRepository, 'latestItemsOfKind' | 'logStamp'>,
) {
  let cached: { stamp: number; value: ReleaseLog } | null = null;
  return () => {
    const stamp = log.logStamp();
    if (cached?.stamp !== stamp) {
      cached = {
        stamp,
        value: releaseLog(
          log.latestItemsOfKind(['git.commit', 'git.refs', 'jira.version']),
        ),
      };
    }
    return cached.value;
  };
}

const asReadiness = (issue: Issue): ReadinessIssue => ({
  key: issue.key,
  summary: issue.summary,
  status: issue.status,
  fixVersions: issue.fixVersions ?? [],
  ...(issue.epic && { epic: issue.epic }),
});

/**
 * The versions of a project as Jira lists them, and those only its issues
 * name (no date, not released), so a project knowledge hasn't read still
 * has a next release.
 */
function versionsOf(
  stored: readonly ReadinessVersion[],
  issues: readonly ReadinessIssue[],
): ReadinessVersion[] {
  const named = [
    ...new Set(issues.flatMap((issue) => issue.fixVersions)),
  ].filter((name) => !stored.some((v) => sameRelease(v.name, name)));
  return [
    ...stored,
    ...named.map((name) => ({ name, date: null, released: false })),
  ];
}

export function createReleaseQueries(deps: {
  projectPage: Queries['projectPage'];
  /** Stored issues by key: those a tag's commit names outside the project. */
  issues: { byKeys(keys: string[]): Map<string, Issue> };
  log: Pick<KnowledgeRepository, 'latestItemsOfKind' | 'logStamp'>;
  notes: Pick<ReleaseNotesRepository, 'edits'>;
  /** A project's unreleased versions as Jira last listed them (`jira.versions`). */
  openVersions?: (project: string) => readonly { name: string }[];
  now?: () => number;
}): Pick<Queries, 'releaseReadiness'> {
  const now = deps.now ?? Date.now;
  const gitLog = cachedReleaseLog(deps.log);
  return {
    releaseReadiness: (params: QueryParams<'releaseReadiness'>) => {
      // No release picked (a project page showing them all): nothing to read.
      if (!params.release.trim()) {
        return {
          data: {
            readiness: releaseReadiness({
              project: params.project,
              release: '',
              issues: [],
              versions: [],
              commits: [],
              refs: [],
              now: now(),
            }),
            notes: [],
          },
          syncedAt: null,
        };
      }
      const page = deps.projectPage({ key: params.project });
      const own = page.data.issues.map(asReadiness);
      const { commits, refs, versions, index } = gitLog();
      // Issues named by commits, beyond the project's: a tag may ship them.
      const ownKeys = new Set(own.map((issue) => issue.key));
      const named = [
        ...new Set(
          commits.flatMap((c) => issueKeysIn(`${c.subject}\n${c.body}`)),
        ),
      ].filter((key) => !ownKeys.has(key));
      const others = [...deps.issues.byKeys(named).values()].map(asReadiness);
      const issues = [...own, ...others];
      const readiness = releaseReadiness({
        project: params.project,
        release: params.release,
        issues,
        versions: versionsOf(versions.get(params.project) ?? [], [
          ...own,
          // Jira's open versions, though no issue carries them yet.
          ...(deps.openVersions?.(params.project) ?? []).map((v) => ({
            key: '',
            summary: '',
            status: { id: '', name: '', category: 'new' as const },
            fixVersions: [v.name],
          })),
        ]),
        commits,
        refs,
        now: now(),
        index,
      });
      const data: ReleaseReadinessPage = {
        readiness,
        notes: releaseNotes(
          readiness,
          issues,
          deps.notes.edits(params.project, params.release),
        ),
      };
      return {
        data,
        syncedAt: page.syncedAt,
        dependsOn: [
          ...(page.dependsOn ?? []),
          topics.knowledge(),
          topics.releases(),
        ],
      };
    },
  };
}
