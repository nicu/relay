// Main's side of the reads that run in product knowledge's reader process
// (knowledge/reads.ts): Triage's suggestions, the handover before a day
// off and Search's Related by meaning. Each asks the process with what only main
// knows (the account, the time, the followed projects, the calendar), so
// none of their reading holds main's thread. With the process stopped (its
// account closing) the answer is empty, as with nothing to suggest.

import type { Handover } from '../../shared/handover';
import type { OffMainContext, OffMainRead } from '../knowledge/reads';
import type { Queries } from './queries';

const EMPTY_HANDOVER = (date: string): Handover => ({
  date,
  absence: null,
  waiting: [],
  onlyYou: [],
  people: [],
});

export function offMainQueries(
  ask: (read: OffMainRead, params: unknown) => Promise<unknown>,
  today: () => string,
): Pick<Queries, OffMainRead> {
  /** The process's answer, else `empty`'s (stopped, or failed). */
  const asked = <T>(read: OffMainRead, params: unknown, empty: T) =>
    (ask(read, params) as Promise<{ data: T; syncedAt: number | null }>).catch(
      () => ({ data: empty, syncedAt: null }),
    );
  return {
    triageSuggestions: (params) => asked('triageSuggestions', params, {}),
    handover: (params) =>
      asked('handover', params, EMPTY_HANDOVER(params?.date ?? today())),
    searchRelated: (params) =>
      asked('searchRelated', params, { issues: [], meaning: false }),
  };
}

export type { OffMainContext };
