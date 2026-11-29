import { topics } from '../../shared/data/topics';
import { QUERY_READS } from '../../shared/data/queries';
import type { SaveImpact } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { impactMoves } from '../../shared/rules/text';
import { useCommandRead } from './useCommandRead';
import type { ReadResult } from './useDataQuery';

/** Edits settle this long before the question is counted again. */
const SETTLE_MS = 300;

/**
 * What saving `rules` (the whole list as it would be; `undefined`: as saved)
 * would move in Inbox (`rules.saveImpact`, docs/rules.md › Saving: stored
 * changes). `null` asks nothing. Counted again when Inbox or the rules
 * change. `data` is null when nothing would move (no question), undefined
 * while counting or when asking nothing.
 */
export function useSaveImpact(
  rules: Rule[] | null | undefined,
): ReadResult<SaveImpact | null> {
  const read = useCommandRead(
    'rules.saveImpact',
    rules ? { rules } : undefined,
    {
      topic: topics.inbox(),
      // Counted again when Inbox or the rules change (a sync, a save).
      reads: [...QUERY_READS.inbox, ...QUERY_READS.rules],
      settle: SETTLE_MS,
      enabled: rules !== null,
    },
  );
  const data =
    rules === null || !read.data
      ? undefined
      : impactMoves(read.data)
        ? read.data
        : null;
  return { ...read, data };
}
