import { isoDate } from '../../shared/calendar';
// Release readiness's read (shared/release-readiness.ts): a project's
// issues as its page counts them, its open Jira versions with their dates
// (`jira.versions`, the `releases` topic) and the notes as edited here. A
// function of what's stored alone, so the read worker answers it too
// (WORKER_QUERIES).

import { releaseLanes, standingReleases } from '../../shared/release-lanes';
import type { Issue } from '../../shared/data/models';
import {
  releaseList,
  type QueryParams,
  type ReleaseReadinessPage,
} from '../../shared/data/queries';
import { epicProgress } from '../../shared/epic';
import { issueKeyProject } from '../../shared/issue-key';
import { topics } from '../../shared/data/topics';
import {
  releaseAcross,
  releaseKey,
  releaseNotes,
  releaseNotesAcross,
  releaseReadiness,
  sameRelease,
  type ReadinessIssue,
  type ReadinessVersion,
} from '../../shared/release-readiness';
import type { ReleaseNotesRepository } from '../db/release-notes';
import type { Queries } from './queries';

/** A Jira version as `jira.versions` keeps it. */
export interface StoredVersion {
  name: string;
  releaseDate?: string;
}

const asReadiness = (issue: Issue): ReadinessIssue => ({
  key: issue.key,
  summary: issue.summary,
  status: issue.status,
  fixVersions: issue.fixVersions ?? [],
  ...(issue.epic && { epic: issue.epic }),
});

/**
 * A project's versions: its open ones as Jira lists them, with their dates,
 * and those only its issues name (no date), so it still has a next release.
 */
export function versionsOf(
  open: readonly StoredVersion[],
  issues: readonly { fixVersions: readonly string[] }[],
): ReadinessVersion[] {
  const listed = open.map((v) => ({
    name: v.name,
    date: v.releaseDate ?? null,
    released: false,
  }));
  const named = [
    ...new Set(issues.flatMap((issue) => issue.fixVersions)),
  ].filter((name) => !listed.some((v) => sameRelease(v.name, name)));
  return [
    ...listed,
    ...named.map((name) => ({ name, date: null, released: false })),
  ];
}

export function createReleaseQueries(deps: {
  projectPage: Queries['projectPage'];
  issueList: Queries['issueList'];
  notes: Pick<ReleaseNotesRepository, 'edits'>;
  /** Every project's unreleased versions as Jira last listed them (`jira.versions`). */
  allVersions: () => Readonly<Record<string, readonly StoredVersion[]>>;
  /** Every project's latest released versions (`jira.releasedVersions`). */
  releasedVersions: () => Readonly<Record<string, readonly StoredVersion[]>>;
}): Pick<
  Queries,
  'releaseReadiness' | 'releasePage' | 'releases' | 'releaseLanes'
> {
  const openVersions = (project: string) => deps.allVersions()[project] ?? [];
  return {
    releases: () => ({
      data: standingReleases(
        deps.allVersions(),
        deps.releasedVersions(),
        isoDate(new Date()),
      ),
      syncedAt: null,
    }),
    releaseLanes: () => ({
      data: releaseLanes(
        deps.allVersions(),
        deps.releasedVersions(),
        isoDate(new Date()),
      ),
      syncedAt: null,
    }),
    releasePage: (params: QueryParams<'releasePage'>) => {
      const key = releaseKey(params.release);
      const list = deps.issueList({ view: releaseList(key) });
      const issues = list.data.map(asReadiness);
      const ofProject = (project: string) =>
        issues.filter((issue) => issueKeyProject(issue.key) === project);
      const across = releaseAcross({
        key,
        issues,
        versions: (project) =>
          versionsOf(openVersions(project), ofProject(project)),
      });
      return {
        data: {
          ...across,
          // By issue count: a release ships issues, whatever their points.
          progress: epicProgress(list.data),
          notes: releaseNotesAcross(across, (readiness) =>
            releaseNotes(
              readiness,
              ofProject(readiness.project),
              deps.notes.edits(readiness.project, readiness.release),
            ),
          ),
        },
        syncedAt: list.syncedAt,
        dependsOn: [...(list.dependsOn ?? []), topics.releases()],
      };
    },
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
            }),
            notes: [],
          },
          syncedAt: null,
        };
      }
      const page = deps.projectPage({ key: params.project });
      const issues = page.data.issues.map(asReadiness);
      const readiness = releaseReadiness({
        project: params.project,
        release: params.release,
        issues,
        versions: versionsOf(openVersions(params.project), issues),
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
        dependsOn: [...(page.dependsOn ?? []), topics.releases()],
      };
    },
  };
}
