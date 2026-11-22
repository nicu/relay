// What a topic that reads what changed asks next (docs/data-layer.md ›
// Changed, and the full pass): what changed since its last read and, once an
// hour, the last day as a check.

import { HOUR } from './read-cache';

/** Asked this far before the last read: search lags, and clocks differ. */
const OVERLAP = 15 * 60_000;
/** How old the last full pass gets before a due sync makes another. */
const FULL_EVERY = HOUR;

/** Where a topic's reads stand, as its cursor keeps it. */
export interface Passes {
  /** When the last read began. */
  at: number;
  /** When the last full pass began. */
  full: number;
  /** What was asked for (the fields): another is read in full. */
  scope: string;
  /**
   * Issues read since that full pass, by the `updated` each then had: what
   * happened until then was seen.
   */
  seen: Record<string, number>;
}

export interface NextPass {
  full: boolean;
  /** Read from here. */
  since: number;
  /** A full pass also looks from here for what search showed late. */
  missedSince: number;
}

/** The cursor's passes. A bare time, as kept before them, is a full pass's. */
export function readPasses(cursor: string | null): Passes | null {
  if (!cursor) return null;
  if (Number(cursor) > 0)
    return { at: Number(cursor), full: 0, scope: '', seen: {} };
  try {
    const kept = JSON.parse(cursor) as Partial<Passes>;
    return typeof kept.at === 'number' && typeof kept.full === 'number'
      ? {
          at: kept.at,
          full: kept.full,
          scope: kept.scope ?? '',
          seen: kept.seen ?? {},
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * The read that begins at `now`. Full: by hand, the first one, another
 * scope, or an hour after the last full pass, never sooner on its own.
 * `last`: when it last synced, for a cursor that doesn't say.
 */
export function nextPass(
  passes: Passes | null,
  {
    now,
    forced,
    scope = '',
    last = now,
  }: { now: number; forced: boolean; scope?: string; last?: number },
): NextPass {
  const since = Math.min(passes?.at ?? last, now) - OVERLAP;
  const full =
    forced ||
    !passes ||
    passes.scope !== scope ||
    !isWithinHour(passes.full, now);
  // A cursor with no full pass looks no further back than its read.
  const missedSince = passes?.full
    ? Math.min(passes.full - OVERLAP, since)
    : since;
  return { full, since, missedSince };
}

/** The cursor after a read that began at `at` and stored `read`. */
export function passed(
  passes: Passes | null,
  {
    at,
    full,
    scope = '',
    read = [],
  }: {
    at: number;
    full: boolean;
    scope?: string;
    read?: readonly { key: string; updated_at: number }[];
  },
) {
  const before = full ? null : passes;
  const seen = { ...before?.seen };
  for (const row of read) seen[row.key] = row.updated_at;
  return JSON.stringify({
    at,
    full: before?.full ?? at,
    scope,
    seen,
  } satisfies Passes);
}

const isWithinHour = (at: number, now: number) =>
  at <= now && now - at < FULL_EVERY;
