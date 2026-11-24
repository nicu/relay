// The change sets' read (query `changeSets`, docs/plans/change-sets.md):
// the sets waiting for review, local only. A pure read, so the read worker
// answers it too.

import type { ChangeSetRepository } from '../db/change-sets';
import type { Queries } from './queries';

/** The sets waiting for review, oldest first. */
export function createChangeSetQueries({
  changeSets,
}: {
  changeSets: Pick<ChangeSetRepository, 'pending'>;
}): Pick<Queries, 'changeSets'> {
  return {
    changeSets: () => ({ data: changeSets.pending(), syncedAt: null }),
  };
}
