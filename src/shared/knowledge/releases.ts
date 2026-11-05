// Releases for product knowledge (docs/plans/product-knowledge.md §2): Jira's
// fix versions per project and the repositories' release tags, matched by
// name. Pure: the same items give the same index.

import { byCodeUnits } from './hash';
import { releaseName as normalRelease } from './releases-names';
import type { Release, ReleaseIndex, SourceItem } from './types';

/**
 * A release's name as versions and tags share it: `v2.3.0`, `2.3.0`,
 * `release-2.3.0` and `release/2.3.0` are all `2.3.0`.
 */
export function releaseName(name: string): string {
  // One reading of names for git ingest and answering; a Jira version that
  // isn't numbered (`Sprint 12`) keeps its own name.
  return normalRelease(name) ?? name.trim();
}

/** Whether a tag's name reads as a release (`2.3.0`, `v1.4`), as git ingest reads it. */
const isReleaseName = (name: string) => normalRelease(name) !== null;

/** `YYYY-MM-DD` of a time, in UTC: the same on every machine. */
export const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The start of a `YYYY-MM-DD` day, in UTC. */
export const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Releases, with what knowledge's views read beside the lookup. */
export interface KnowledgeReleases extends ReleaseIndex {
  /** Every release, oldest first (by date, then name). */
  all(): Release[];
  /** The projects a repository's tags match, sorted. */
  projectsOf(repo: string): string[];
  /** A release by name in a project, or in a repository's projects or tags. */
  find(
    name: string,
    where?: { project?: string; repo?: string },
  ): Release | undefined;
  /** When a release took effect (its date), if it has one. */
  timeOf(release: Release): number | null;
}

/**
 * The release index from the log's versions, tags and commits. Releases
 * come from `jira.version` (per project) and from `git.tag`: a tag whose
 * name matches a project's version is that version; a repository maps to
 * the projects whose version names its tags match. A tag no version
 * matches is a release of its repository alone, dated by the tag.
 */
export function buildReleaseIndex(
  items: readonly SourceItem[],
): KnowledgeReleases {
  const versions = new Map<string, Release>();
  const tags = new Map<string, Map<string, number>>(); // repo → name → tagged at
  const firstTags = new Map<string, string>(); // repo@sha → tag name
  const tagOnly = new Map<string, Release>();
  const sorted = [...items].sort((a, b) => byCodeUnits(a.id, b.id));

  for (const item of sorted) {
    if (item.kind === 'jira.version') {
      const { project, name, releaseDate, released } = item.content;
      const normal = releaseName(name);
      versions.set(`${project}/${normal}`, {
        id: `release:${project}/${normal}`,
        project,
        name: normal,
        date: releaseDate,
        released,
      });
    }
    if (item.kind === 'git.tag' && isReleaseName(item.content.name)) {
      const named = tags.get(item.content.repo) ?? new Map<string, number>();
      tags.set(item.content.repo, named);
      named.set(releaseName(item.content.name), item.occurredAt);
    }
    if (item.kind === 'git.commit' && item.content.firstTag) {
      const { repo, sha, firstTag } = item.content;
      firstTags.set(`${repo}@${sha}`, releaseName(firstTag));
      const named = tags.get(repo) ?? new Map<string, number>();
      tags.set(repo, named);
      if (!named.has(releaseName(firstTag))) {
        named.set(releaseName(firstTag), Number.NaN);
      }
    }
  }

  const projects = [
    ...new Set([...versions.values()].map((r) => r.project)),
  ].sort(byCodeUnits);
  const repoProjects = new Map<string, string[]>();
  for (const [repo, named] of tags) {
    repoProjects.set(
      repo,
      projects.filter((project) =>
        [...named.keys()].some((name) => versions.has(`${project}/${name}`)),
      ),
    );
    for (const [name, at] of named) {
      const matched = repoProjects
        .get(repo)!
        .some((project) => versions.has(`${project}/${name}`));
      if (matched) continue;
      tagOnly.set(`${repo}/${name}`, {
        id: `release:${repo}/${name}`,
        project: repo,
        name,
        date: Number.isNaN(at) ? null : utcDay(at),
        released: true,
      });
    }
  }

  const inRepo = (repo: string, name: string) => {
    for (const project of repoProjects.get(repo) ?? []) {
      const found = versions.get(`${project}/${name}`);
      if (found) return found;
    }
    return tagOnly.get(`${repo}/${name}`);
  };

  const timeOf = (release: Release) =>
    release.date ? dayStart(release.date) : null;
  const all = [...versions.values(), ...tagOnly.values()].sort(
    (a, b) =>
      (timeOf(a) ?? Infinity) - (timeOf(b) ?? Infinity) ||
      byCodeUnits(a.name, b.name) ||
      byCodeUnits(a.id, b.id),
  );

  return {
    version: (project, name) => versions.get(`${project}/${releaseName(name)}`),
    ofCommit(repo, sha) {
      const name = firstTags.get(`${repo}@${sha}`);
      return name === undefined ? undefined : inRepo(repo, name);
    },
    releases: (repo) => (tags.get(repo)?.size ?? 0) > 0,
    all: () => all,
    projectsOf: (repo) => repoProjects.get(repo) ?? [],
    find(name, where = {}) {
      const normal = releaseName(name);
      if (where.project) {
        return (
          versions.get(`${where.project}/${normal}`) ??
          tagOnly.get(`${where.project}/${normal}`)
        );
      }
      if (where.repo) return inRepo(where.repo, normal);
      return all.find((release) => release.name === normal);
    },
    timeOf,
  };
}
