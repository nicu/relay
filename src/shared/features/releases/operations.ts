// Releases (docs/plans/releases.md): a release's readiness, page, Timeline
// and notes (local only, undoable), and every project's releases together.

import { z } from 'zod';
import { command, mutation, noInput, query, typed } from '../../operations';
import { projectList, releaseList, topics } from '../../data/topics';
import type {
  ReleasePage,
  ReleaseReadinessPage,
  ReleaseRoadmap,
} from '../../data/queries';
import type { ReleaseLane } from '../../release-lanes';
import type { BatchOutcome } from '../../batch';
import type { IssueStatus, MoveOutcome } from '../../data/models';
import { releaseKey, type UpcomingRelease } from '../../release-readiness';

/** Takes nothing (`Record<string, never>`). */
const none = z.object({});
/** A project's key. */
const project = z.string();
/** A release's name (a fix version), or for one across projects its key. */
const release = z.string();
const key = z.string();
const keys = z.array(key);
/** A field menu's target: one issue, or (`keys`, several) the selection. */
const selection = z.object({ key, keys: keys.optional() });

export const RELEASE_MUTATIONS = {
  /** Sets one line of a release's notes; null puts the issue's summary back. */
  releaseNoteEdit: mutation({
    access: 'local',
    input: z.object({
      project,
      release,
      key: z.string(),
      text: z.string().nullable(),
    }),
  }),
};

export const RELEASE_QUERIES = {
  /**
   * A release's readiness (a fix version of a project): what's still open,
   * done but not in its git tag, in the tag but not in the release, and its
   * notes draft as edited here (`shared/release-readiness.ts`).
   */
  releaseReadiness: query({
    worker: true,
    access: 'read',
    input: z.object({ project, release }),
    output: typed<ReleaseReadinessPage>(),
    reads: [
      'issue_development',
      'issue_lists',
      'issues',
      'outbox',
      'release_notes',
      'settings',
      'sync_state',
    ],
    topic: ({ project }) => topics.list(projectList(project)),
  }),
  /**
   * One release across every project it's in (docs/plans/releases.md), by
   * any of its names or its key (`4.2`, `v4.2.0`, `#4.2`): each project's
   * readiness, the totals and the dates, from its own list (topic
   * `list:release:#4.2`, fetched on first read).
   */
  releasePage: query({
    worker: true,
    access: 'read',
    input: z.object({ release }),
    output: typed<ReleasePage>(),
    // inbox_events and issue_seen: a row's changed-since-seen dot.
    reads: [
      'inbox_events',
      'issue_development',
      'issue_lists',
      'issue_seen',
      'issues',
      'outbox',
      'release_notes',
      'settings',
      'sync_state',
    ],
    topic: ({ release }) => topics.list(releaseList(releaseKey(release))),
  }),
  /**
   * A release's issues as its Timeline reads them (docs/plans/releases.md ›
   * Timeline): each with what a burn-up and a Gantt read, and the epics
   * holding them, each with only the release's issues. An epic not stored
   * has no row; its issues still count in `children`.
   */
  releaseRoadmap: query({
    worker: true,
    access: 'read',
    input: z.object({ release }),
    output: typed<ReleaseRoadmap>(),
    reads: [
      'issue_development',
      'issue_lists',
      'issue_seen',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: ({ release }) => topics.list(releaseList(releaseKey(release))),
  }),
  /**
   * Every project's upcoming releases, merged by release, soonest first
   * (`upcomingReleases`): what Go to Release offers.
   */
  releases: query({
    worker: true,
    access: 'read',
    input: none,
    output: typed<UpcomingRelease[]>(),
    reads: ['settings'],
    topic: () => topics.releases(),
  }), // left behind marked (`standingReleases`)
  /**
   * The Releases page's releases: each project's shipped, current and next,
   * merged, in date order (`releaseLanes`).
   */
  releaseLanes: query({
    worker: true,
    access: 'read',
    input: none,
    output: typed<ReleaseLane[]>(),
    reads: [
      'issue_development',
      'issue_lists',
      'issues',
      'outbox',
      'settings',
      'sync_state',
    ],
    topic: () => topics.releases(),
  }),
};

// Release readiness (shared/release-readiness.ts): a project's release
// against its git tags. `main` ones take explicit targets; the window's
// act on the project page's shown release and selection.
export const RELEASE_COMMANDS = {
  /**
   * Moves issues from a release to the one after it (`nextRelease`), as
   * `issues.editListMany` does; `to`: null when there's none.
   */
  'releases.moveToNext': command({
    host: 'main',
    title: 'Move to next release',
    input: z.object({
      keys,
      /** The release's project; none: each issue's own (a release across projects). */
      project: project.optional(),
      release,
    }),
    output: typed<{ to: string | null; outcome: BatchOutcome | null }>(),
  }),
  /** Adds a release to issues' fix versions (each keeps what it has). */
  'releases.add': command({
    host: 'main',
    title: 'Add to release',
    input: z.object({ keys, release }),
    output: typed<BatchOutcome>(),
  }),
  /**
   * Moves a done issue back to work: the first In progress status its
   * workflow leads to, else To do (`reopenTarget`), through `issues.move`.
   * `to`: null with `reason` when there's no way back from here.
   */
  'releases.reopen': command({
    host: 'main',
    title: 'Reopen',
    input: z.object({ key }),
    output: typed<{
      to: IssueStatus | null;
      outcome: MoveOutcome | null;
      reason?: string;
    }>(),
  }),
  /** Copies a release's notes draft as Markdown; returns the text. */
  /** Without `project`: the release's notes across every project it's in. */
  'releases.copyNotes': command({
    host: 'main',
    title: 'Copy release notes',
    input: z.object({ project: project.optional(), release }),
    output: typed<{ text: string }>(),
  }),
  /** Sets one line of a release's notes (local only); null or empty: the summary again. */
  'releases.setNote': command({
    host: 'main',
    title: 'Edit release note',
    input: z.object({
      project,
      release,
      key,
      text: z.string().nullable(),
    }),
  }),
  /**
   * Shows a release's page, across every project it's in, by any of its
   * names (`4.2`, `v4.2.0`): in the window's tab, or a new one with `tab`
   * (docs/plans/releases.md).
   */
  'releases.open': command({
    host: 'window',
    title: 'Open release',
    input: z.object({ name: z.string(), tab: z.boolean().optional() }),
  }),
  /** The shown release's selected issues to the next release. */
  'releases.moveToNextSelected': command({
    // A project's shown release (release readiness): its selected issues to
    // the next release or into this one, reopen one, copy its notes.
    keys: 'Mod+Alt+V',
    host: 'window',
    title: 'Move to next release',
    palette: {
      appliesTo: 'issue',
      many: true,
      keywords: 'release fix version postpone slip next later readiness',
    },
    input: selection,
  }),
  /** The selected issues into the shown release. */
  'releases.addSelected': command({
    keys: 'Mod+Alt+Shift+V',
    host: 'window',
    title: 'Add to this release',
    palette: {
      appliesTo: 'issue',
      many: true,
      keywords: 'release fix version tag include readiness',
    },
    input: selection,
  }),
  /** The selected done issue back to work (`releases.reopen`). */
  'releases.reopenSelected': command({
    keys: 'Mod+Alt+Shift+O',
    host: 'window',
    title: 'Reopen',
    palette: {
      appliesTo: 'issue',
      single: true,
      keywords: 'release reopen not merged undone back to work readiness',
    },
    input: z.object({ key }),
  }),
  /**
   * On a release's page: its notes draft across projects, in a popover from
   * its toolbar's Notes (each line edited in place, Copy).
   */
  'releases.showNotes': command({
    host: 'window',
    title: 'Release notes…',
    palette: {
      section: 'view',
      keywords: 'release notes changelog draft edit readiness',
    },
    input: noInput,
  }),
  /** Copies the shown release's notes (`releases.copyNotes`). */
  'releases.copyNotesSelected': command({
    keys: 'Mod+Alt+Shift+L',
    host: 'window',
    title: 'Copy release notes',
    palette: {
      section: 'view',
      keywords: 'release notes changelog copy markdown clipboard readiness',
    },
    input: noInput,
  }),
};
