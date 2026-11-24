// The browser bridge's captures (query `captures`, docs/plans/browser-bridge.md
// › Captures): the app's folder, listed for this account's windows as for any
// other. Main's alone: the folder isn't in the database.

import type { Queries } from './queries';

export function createCaptureQueries({
  captures,
}: {
  captures: { list(): ReturnType<Queries['captures']>['data'] };
}): Pick<Queries, 'captures'> {
  return {
    captures: () => ({ data: captures.list(), syncedAt: null }),
  };
}
