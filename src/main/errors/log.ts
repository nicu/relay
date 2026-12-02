// The error log's one way in (docs/data-layer.md › Error log): every source
// calls `record`, which redacts before anything is stored, and `resolve`
// once what failed later works or is dropped. Electron-free, so tests and
// the demo seed use it as main does; features/errors.ts gives it its store,
// commands and keep window.

import {
  redactError,
  type ErrorResolution,
  type NewError,
} from '../../shared/errors';
import type { Database } from '../db/database';
import type { ErrorLogRepository } from '../db/error-log';
import { repositoriesOf } from '../db/repositories';

export interface ErrorLog {
  /** Stores an error, secrets taken out; its id. Never throws. */
  record(error: NewError): number | null;
  /** What failed about `ref` worked, or was dropped. */
  resolve(ref: string, resolution: ErrorResolution): void;
  /**
   * What failed about `ref` works again: resolved `succeeded` when this run
   * recorded it, else nothing, with no read of the table, so a read or a
   * write may call it on every success.
   */
  recovered(ref: string): void;
  /** The table, for reads and upkeep. */
  readonly repository: ErrorLogRepository;
  /** Called after every change (recorded, resolved, seen, cleared). */
  onChange(listener: () => void): () => void;
  /** Tells the listeners of a change made through `repository`. */
  changed(): void;
}

/** What a part of the app needs to record and resolve errors, and no more. */
export type ErrorRecorder = Pick<ErrorLog, 'record' | 'resolve' | 'recovered'>;

/**
 * Every `ref` the app records, in one table, so recording and resolving
 * name the same thing (docs/data-layer.md › Error log). A ref is what the
 * error is about: the same unresolved ref and message counts once more.
 */
export const errorRefs = {
  /** An outbox op Jira refused. */
  outbox: (opId: number) => `outbox:${opId}`,
  /** A sync topic that failed. */
  sync: (topic: string) => `sync:${topic}`,
  /** A plugin's command or process. */
  plugin: (plugin: string) => `plugin:${plugin}`,
  /** One of the site's own reads (`fields`, `projects`, `versions:PAY`). */
  site: (what: string) => `site:${what}`,
  /** A part of an issue's read beside its details (`remote links`). */
  issuePart: (key: string, what: string) => `issue:${key}:${what}`,
  /** An attachment by Jira's id (its media id, for rich text). */
  attachment: (id: string) => `attachment:${id}`,
  /** A search Jira refused, read another way instead (`mentions`). */
  refused: (what: string) => `refused:${what}`,
  /** A query that failed, by name. */
  query: (name: string) => `query:${name}`,
  /** A mutation that failed, by name. */
  mutation: (name: string) => `mutation:${name}`,
  /** A background refresh after a write (`issue:KEY`). */
  refresh: (what: string) => `refresh:${what}`,
  /** An MCP server listener (`listen`, `requests`). */
  mcp: (what: string) => `mcp:${what}`,
  /** An Assistant data tool, by name. */
  assistantTool: (name: string) => `assistant-tool:${name}`,
  /** The Search page's Search Jira. */
  searchJira: 'search:jira',
  /** Looking people up in Jira (a people menu, @mentions). */
  searchPeople: 'search:people',
  /** The read worker stopping. */
  readWorker: 'read-worker',
  /** The search index and backlinks catching up. */
  indexing: 'indexing',
  /** Releasing an undo step's resources. */
  undo: 'undo',
  /** A browser capture's video. */
  browserVideo: 'browser:video',
  /** Listening for the browser extension. */
  browserListen: 'browser:listen',
  /** An account that couldn't open. */
  accountOpen: 'accounts:open',
  /** An account's data that couldn't all be removed. */
  accountRemove: 'accounts:remove',
  /** A desktop notification the system didn't show. */
  notification: 'notification',
} as const;

export function createErrorLog(
  db: Database,
  {
    now = Date.now,
    closed = () => false,
  }: {
    now?: () => number;
    /**
     * Whether its account has closed (a switch): work that finishes after
     * that has nowhere to go and is dropped quietly, not a second error.
     */
    closed?: () => boolean;
  } = {},
): ErrorLog {
  const repository = repositoriesOf(db).errorLog;
  const listeners = new Set<() => void>();
  /** Refs this run recorded and nothing resolved since. */
  const open = new Set<string>();
  const changed = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        console.warn('[errors] a listener failed', error);
      }
    }
  };
  const resolve: ErrorLog['resolve'] = (ref, resolution) => {
    if (closed()) return;
    open.delete(ref);
    try {
      if (repository.resolve(ref, resolution, now()) > 0) changed();
    } catch (failure) {
      console.warn('[errors] not resolved', failure);
    }
  };
  return {
    record(error) {
      if (closed()) return null;
      try {
        const id = repository.add(redactError(error), now());
        if (error.ref) open.add(error.ref);
        changed();
        return id;
      } catch (failure) {
        // Logging an error must never become one.
        console.warn('[errors] not recorded', failure);
        return null;
      }
    },
    resolve,
    recovered(ref) {
      if (open.has(ref)) resolve(ref, 'succeeded');
    },
    repository,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    changed,
  };
}
