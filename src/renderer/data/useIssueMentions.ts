import type { IssueMention } from '../../shared/mentions';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

// Backlinks (docs/plans/notion-obsidian.md § 1): the stored places naming
// an issue's key, local only. Any issue's text may name it, so the read
// follows `search` (and `knowledge`, for commits).

/** The places naming `key`, each with whether its issue is linked to it. */
export function useIssueMentions(key: string): ReadResult<IssueMention[]> {
  return useDataQuery('issueMentions', { key });
}

/** The same, read once (a menu, ⌘K). */
export const readIssueMentions = (key: string) =>
  readOnce('issueMentions', { key });
