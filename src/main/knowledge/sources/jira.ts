// Product knowledge's Jira source (docs/plans/product-knowledge.md §7, stream
// A): reads the followed projects into the append-only log. Per project:
// every version and component, then every issue (the first run from the
// start, later runs from a cursor, a day early) with every comment and its
// changelog. The log versions an item only when its content changed, so a
// re-read issue costs nothing and an edited comment becomes a new version.
//
// For integration (not wired here):
// - `createJiraKnowledgeSource({ client, online, log, cursors, now })`, where
//   `log` is the KnowledgeRepository, `client` the sync's ClientSource and
//   `cursors` `syncStateCursors(syncState)`;
// - `source.sync({ projects, signal, onProgress })` with `projects.followed`,
//   `onProgress` feeding `knowledge.status` (phase `jira`);
// - `JiraKnowledgeOffline`: what it throws, before appending anything, when
//   Jira can't be reached; an issue already read stays (with its comments and
//   changelog, never without them), and the next run goes on from its cursor.

import {
  completeIssue,
  countKnowledgeIssues,
  fetchAllVersions,
  fetchComponents,
  knowledgeJql,
  searchKnowledgeIssues,
} from '../../jira/knowledge';
import { isOfflineError, type JiraClient } from '../../jira';
import { mapLimit } from '../../jira/worklogs';
import type { KnowledgeRepository } from '../../db/knowledge';
import type { SyncStateRepository } from '../../db/sync-state';
import { issueItems, toComponentItem, toVersionItem } from './jira-items';

/** Issues whose comments and changelog are completed at once. */
const CONCURRENCY = 4;

/** How far a sync has got, for `knowledge.status`. */
export interface KnowledgeProgress {
  /** `Reading PAY · 120 of 840 issues`. */
  label: string;
  done: number;
  total: number;
}

/** Where each source's incremental read stands (epoch ms), by key (`jira:PAY`). */
export interface KnowledgeCursors {
  get(key: string): number | null;
  set(key: string, at: number): void;
}

/**
 * Cursors kept in sync state, under the `knowledge` topic, as one JSON
 * object by key: a key is written without touching the others, so other
 * sources (`git:relay-web`) can keep theirs beside Jira's.
 */
export function syncStateCursors(
  syncState: Pick<SyncStateRepository, 'cursor' | 'setCursor'>,
): KnowledgeCursors {
  const read = (): Record<string, number> => {
    try {
      const parsed: unknown = JSON.parse(syncState.cursor('knowledge') ?? '{}');
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, number>)
        : {};
    } catch {
      return {};
    }
  };
  return {
    get: (key) => {
      const at = read()[key];
      return typeof at === 'number' ? at : null;
    },
    set: (key, at) =>
      syncState.setCursor(
        'knowledge',
        JSON.stringify({ ...read(), [key]: at }),
      ),
  };
}

/** Jira couldn't be reached: nothing half-read went into the log. */
export class JiraKnowledgeOffline extends Error {
  constructor(project?: string, options?: { cause: unknown }) {
    super(
      project
        ? `Jira is offline: product knowledge stopped reading ${project}.`
        : 'Jira is offline: product knowledge can only read Jira online.',
      options,
    );
    this.name = 'JiraKnowledgeOffline';
  }
}

export interface JiraKnowledgeDeps {
  /** The live Jira client while connected, otherwise null. */
  client: () => JiraClient | null;
  /** Whether a request has a chance; offline, a sync fails at once. */
  online?: () => boolean;
  log: Pick<KnowledgeRepository, 'appendItems'>;
  cursors: KnowledgeCursors;
  now: () => number;
}

export interface JiraKnowledgeSource {
  /**
   * Reads the projects (`projects.followed`) into the log, in order.
   * Returns how many item versions it appended.
   */
  sync(options: {
    projects: readonly string[];
    signal?: AbortSignal;
    onProgress?: (progress: KnowledgeProgress) => void;
  }): Promise<{ appended: number }>;
}

const count = (n: number) => n.toLocaleString('en-US');

/** The cursor key of a project's issues. */
export const jiraCursorKey = (project: string) => `jira:${project}`;

export function createJiraKnowledgeSource(
  deps: JiraKnowledgeDeps,
): JiraKnowledgeSource {
  const { log, cursors, now } = deps;

  const connected = () => {
    const client = deps.client();
    if (!client || deps.online?.() === false) throw new JiraKnowledgeOffline();
    return client;
  };

  async function readProject(
    client: JiraClient,
    project: string,
    signal: AbortSignal | undefined,
    progress: (progress: KnowledgeProgress) => void,
  ) {
    let appended = 0;
    progress({ label: `Reading ${project} · versions`, done: 0, total: 0 });
    const [versions, components] = await Promise.all([
      fetchAllVersions(client, project, signal),
      fetchComponents(client, project, signal),
    ]);
    const releases = [
      ...versions.map((dto) => toVersionItem(project, dto)),
      ...components.map((dto) => toComponentItem(project, dto)),
    ].filter((item) => item !== null);
    appended += log.appendItems(releases, now());

    const key = jiraCursorKey(project);
    let cursor = cursors.get(key);
    const jql = knowledgeJql(project, cursor);
    let total = await countKnowledgeIssues(client, jql, signal);
    let done = 0;
    const issues = () => {
      total = Math.max(total, done);
      progress({
        label: `Reading ${project} · ${count(done)} of ${count(total)} issues`,
        done,
        total,
      });
    };
    issues();
    let token: string | undefined;
    do {
      signal?.throwIfAborted();
      const page = await searchKnowledgeIssues(client, jql, token, signal);
      const complete = await mapLimit(page.issues, CONCURRENCY, (dto) =>
        completeIssue(client, dto, signal),
      );
      signal?.throwIfAborted();
      // A page goes in whole, each issue with its comments and changelog;
      // the cursor follows, since pages come oldest change first.
      appended += log.appendItems(complete.flatMap(issueItems), now());
      for (const dto of page.issues) {
        const at = Date.parse(dto.fields?.updated ?? '');
        if (!Number.isNaN(at) && at > (cursor ?? -Infinity)) cursor = at;
      }
      if (cursor !== null) cursors.set(key, cursor);
      done += page.issues.length;
      issues();
      token = page.nextPageToken;
    } while (token);
    return appended;
  }

  return {
    async sync({ projects, signal, onProgress = () => {} }) {
      const client = connected();
      let appended = 0;
      for (const project of projects) {
        signal?.throwIfAborted();
        try {
          appended += await readProject(client, project, signal, onProgress);
        } catch (error) {
          if (isOfflineError(error))
            throw new JiraKnowledgeOffline(project, { cause: error });
          throw error;
        }
      }
      return { appended };
    },
  };
}
