// Releases (docs/plans/releases.md): a release's readiness, page, Timeline
// and notes (local only, undoable), and every project's releases together.

import { z } from 'zod';
import { mutation, query, typed } from '../../operations';
import { projectList, releaseList, topics } from '../../data/topics';
import type {
  ReleasePage,
  ReleaseReadinessPage,
  ReleaseRoadmap,
} from '../../data/queries';
import type { ReleaseLane } from '../../release-lanes';
import { releaseKey, type UpcomingRelease } from '../../release-readiness';

/** Takes nothing (`Record<string, never>`). */
const none = z.object({});
/** A project's key. */
const project = z.string();
/** A release's name (a fix version), or for one across projects its key. */
const release = z.string();

export const RELEASE_MUTATIONS = {
  /** Sets one line of a release's notes; null puts the issue's summary back. */
  releaseNoteEdit: mutation({
    input: z.object({
      project,
      release,
      key: z.string(),
      text: z.string().nullable(),
    }),
    touches: [topics.releases()],
  }),
};

export const RELEASE_QUERIES = {
  /**
   * A release's readiness (a fix version of a project): what's still open,
   * done but not in its git tag, in the tag but not in the release, and its
   * notes draft as edited here (`shared/release-readiness.ts`).
   */
  releaseReadiness: query({
    input: z.object({ project, release }),
    output: typed<ReleaseReadinessPage>(),
    topic: ({ project }) => topics.list(projectList(project)),
  }),
  /**
   * One release across every project it's in (docs/plans/releases.md), by
   * any of its names or its key (`4.2`, `v4.2.0`, `#4.2`): each project's
   * readiness, the totals and the dates, from its own list (topic
   * `list:release:#4.2`, fetched on first read).
   */
  releasePage: query({
    input: z.object({ release }),
    output: typed<ReleasePage>(),
    topic: ({ release }) => topics.list(releaseList(releaseKey(release))),
  }),
  /**
   * A release's issues as its Timeline reads them (docs/plans/releases.md ›
   * Timeline): each with what a burn-up and a Gantt read, and the epics
   * holding them, each with only the release's issues. An epic not stored
   * has no row; its issues still count in `children`.
   */
  releaseRoadmap: query({
    input: z.object({ release }),
    output: typed<ReleaseRoadmap>(),
    topic: ({ release }) => topics.list(releaseList(releaseKey(release))),
  }),
  /**
   * Every project's upcoming releases, merged by release, soonest first
   * (`upcomingReleases`): what Go to Release offers.
   */
  releases: query({
    input: none,
    output: typed<UpcomingRelease[]>(),
    topic: () => topics.releases(),
  }), // left behind marked (`standingReleases`)
  /**
   * The Releases page's releases: each project's shipped, current and next,
   * merged, in date order (`releaseLanes`).
   */
  releaseLanes: query({
    input: none,
    output: typed<ReleaseLane[]>(),
    topic: () => topics.releases(),
  }),
};
