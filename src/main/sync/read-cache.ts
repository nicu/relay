// What's asked of Jira beside the sync topics (menus, searches, files), kept
// by the cache rule (docs/data-layer.md › The cache rule): an answer, none
// and a failure alike stand for their window, restarts included.

import { isApiError, isRateLimitError } from 'jira.js';
import type { Database } from '../db/database';
import { createReadCacheRepository } from '../db/read-cache';
import { jiraMessage } from '../jira/errors';
import { isOfflineError } from '../jira/issues';
import { FRESH_FOR, isWithin } from './engine';

export const HOUR = 60 * 60_000;
export const DAY = 24 * HOUR;
/** Longer than any window: what's older answers nothing. */
const KEPT_FOR = 8 * DAY;

/** A failure that still holds: Jira wasn't asked. */
export class CachedFailure extends Error {
  override name = 'CachedFailure';
}

/**
 * Nothing about what was asked, so not kept: a rate limit, a request
 * dropped, and the network gone (Jira out of reach with it up is a failure).
 */
const passing = (error: unknown, online: boolean) =>
  (!online && isOfflineError(error)) ||
  isRateLimitError(error) ||
  (isApiError(error) && error.status === 429) ||
  (error instanceof Error && error.name === 'AbortError');

export interface ReadOptions<T> {
  /** How long an answer holds; by default Settings › Sync every. */
  window?: number;
  /** Someone asked by hand: what's kept doesn't answer. */
  forced?: boolean;
  /** False: what the answer named isn't stored any more. */
  valid?: (value: T) => boolean;
}

export type ReadCache = ReturnType<typeof createReadCache>;

/**
 * `interval`: Settings › Sync every, which is also how long a failure holds.
 * `online`: whether the machine's network is up.
 */
export function createReadCache(
  db: Database,
  interval: () => number = () => FRESH_FOR,
  online: () => boolean = () => true,
) {
  const kept = createReadCacheRepository(db);
  const running = new Map<
    string,
    { work: Promise<unknown>; forced: boolean }
  >();
  /** Bumped by `clear`: what began before it keeps nothing. */
  let generation = 0;

  /** The answer that still holds, or none; throws a failure that does. */
  const held = <T>(id: string, window = interval()) => {
    const read = kept.get(id);
    if (!read) return null;
    if (read.failed !== null) {
      if (isWithin(read.at, interval())) throw new CachedFailure(read.failed);
      return null;
    }
    return isWithin(read.at, window) ? { value: read.value as T } : null;
  };
  let prunedAt = Date.now();
  const prune = () => {
    prunedAt = Date.now();
    kept.prune(prunedAt - KEPT_FOR, prunedAt - HOUR);
  };
  const mark = (id: string, value?: unknown) => {
    if (!isWithin(prunedAt, HOUR)) prune();
    kept.set(id, { at: Date.now(), failed: null, value });
  };
  const fail = (id: string, error: unknown) => {
    // A failure answered from here is no new one.
    if (passing(error, online()) || error instanceof CachedFailure) return;
    kept.set(id, {
      at: Date.now(),
      failed: jiraMessage(error) || 'Jira didn’t answer.',
      value: undefined,
    });
  };

  const read = async <T>(
    id: string,
    options: ReadOptions<T>,
    work: () => Promise<T>,
  ): Promise<T> => {
    const { window, forced = false, valid } = options;
    if (!forced) {
      const found = held<T>(id, window);
      if (found && (valid?.(found.value) ?? true)) return found.value;
    }
    const under = running.get(id);
    if (under) {
      if (!forced || under.forced) return under.work as Promise<T>;
      // By hand: what began before it may not have what's asked for.
      await under.work.catch(() => undefined);
      return read(id, options, work);
    }
    const began = generation;
    const run = (async () => {
      try {
        const value = await work();
        if (began === generation) mark(id, value);
        return value;
      } catch (error) {
        if (began === generation) fail(id, error);
        throw error;
      }
    })();
    running.set(id, { work: run, forced });
    try {
      return await run;
    } finally {
      if (running.get(id)?.work === run) running.delete(id);
    }
  };

  return {
    /** Answers from what's kept, else runs `work` once for all who ask. */
    read,
    held,
    mark,
    fail,
    /** Whether an answer, or a failure, still holds. */
    holds(id: string, window = interval()) {
      const found = kept.get(id);
      return (
        !!found &&
        isWithin(found.at, found.failed === null ? window : interval())
      );
    },
    /** What was last answered, however old. */
    last: <T>(id: string) => kept.get(id)?.value as T | undefined,
    /** When it was last read; none while it's never read. */
    readAt: (id: string) => kept.get(id)?.at,
    /** Whether it was ever asked. */
    asked: (id: string) => kept.get(id) !== null,
    forget: kept.forget,
    forgetPrefix: kept.forgetPrefix,
    forgetFailures: kept.forgetFailures,
    prune,
    /** Refresh Everything, Clear data: none of it holds. */
    clear() {
      generation++;
      running.clear();
      kept.clear();
    },
    /** Signed out: the site's setup is gone, and what's under way with it. */
    signedOut() {
      generation++;
      running.clear();
      kept.clearSetup();
    },
  };
}
