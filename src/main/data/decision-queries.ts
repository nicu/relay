// An epic's decision record (docs/plans/decision-record.md): a function of
// what's stored alone, so the read worker answers it too (WORKER_QUERIES).

import type { DecisionRepository } from '../db/decisions';
import type { Queries } from './queries';

export function createDecisionQueries({
  decisions,
}: {
  decisions: Pick<DecisionRepository, 'ofEpic'>;
}): Pick<Queries, 'decisions'> {
  return {
    decisions: ({ epicKey }) => ({
      data: decisions.ofEpic(epicKey.trim().toUpperCase()),
      syncedAt: null,
    }),
  };
}
