import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { topics } from '../../shared/data/topics';
import type { SaveImpact } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { impactMoves } from '../../shared/rules/text';
import { runCommand } from '../hooks/useCommands';

/** Edits settle this long before the question is counted again. */
const SETTLE_MS = 300;

/**
 * What saving `rules` (the whole list as it would be; `undefined`: as saved)
 * would move in Inbox (`rules.saveImpact`, docs/rules.md › Saving: stored
 * changes). `null` asks nothing. Counted again when Inbox or the rules
 * change. Null when nothing would move (no question), undefined while
 * counting or when asking nothing.
 */
export function useSaveImpact(
  rules: Rule[] | null | undefined,
): SaveImpact | null | undefined {
  const key = rules === null ? null : JSON.stringify(rules ?? '*');
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [key]);

  const result = useQuery({
    // Under the inbox topic, so a change there (a sync, a save) counts again.
    queryKey: [topics.inbox(), 'rules.saveImpact', settled],
    queryFn: () =>
      runCommand(
        'rules.saveImpact',
        settled === null || settled === '"*"'
          ? undefined
          : { rules: JSON.parse(settled) as Rule[] },
      ).then((impact) => impact ?? null),
    enabled: settled !== null && key !== null,
    placeholderData: keepPreviousData,
  });
  if (key === null || !result.data) return undefined;
  return impactMoves(result.data) ? result.data : null;
}
