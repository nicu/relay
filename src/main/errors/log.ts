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
import {
  createErrorLogRepository,
  type ErrorLogRepository,
} from '../db/error-log';

export interface ErrorLog {
  /** Stores an error, secrets taken out; its id. Never throws. */
  record(error: NewError): number | null;
  /** What failed about `ref` worked, or was dropped. */
  resolve(ref: string, resolution: ErrorResolution): void;
  /** The table, for reads and upkeep. */
  readonly repository: ErrorLogRepository;
  /** Called after every change (recorded, resolved, seen, cleared). */
  onChange(listener: () => void): () => void;
  /** Tells the listeners of a change made through `repository`. */
  changed(): void;
}

/** `ref`s by source, so recording and resolving name the same thing. */
export const errorRefs = {
  outbox: (opId: number) => `outbox:${opId}`,
  sync: (topic: string) => `sync:${topic}`,
  plugin: (plugin: string) => `plugin:${plugin}`,
};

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
  const repository = createErrorLogRepository(db);
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        console.warn('[errors] a listener failed', error);
      }
    }
  };
  return {
    record(error) {
      if (closed()) return null;
      try {
        const id = repository.add(redactError(error), now());
        changed();
        return id;
      } catch (failure) {
        // Logging an error must never become one.
        console.warn('[errors] not recorded', failure);
        return null;
      }
    },
    resolve(ref, resolution) {
      if (closed()) return;
      try {
        if (repository.resolve(ref, resolution, now()) > 0) changed();
      } catch (failure) {
        console.warn('[errors] not resolved', failure);
      }
    },
    repository,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    changed,
  };
}
