import { useMemo } from 'react';
import type { WorklogDraft } from '../../shared/data/models';
import { entrySeconds } from '../../shared/timers';
import type { ReadResult } from '../data/useDataQuery';
import { useWorklogDrafts } from '../data/useWorklogs';
import { useNow } from './useNow';

/**
 * Timesheet drafts from `from` up to `to` (YYYY-MM-DD, `to` not included),
 * timers' entries among them: a running one grows with the clock.
 */
export function useLiveWorklogDrafts(
  from: string,
  to: string,
): ReadResult<WorklogDraft[]> {
  const read = useWorklogDrafts(from, to);
  const live =
    read.data?.some((draft) => draft.timer && draft.timer.runningSince) ??
    false;
  const now = useNow(live ? 15_000 : 3_600_000);
  const data = useMemo(
    () =>
      live
        ? read.data?.map((draft) =>
            draft.timer?.runningSince
              ? {
                  ...draft,
                  seconds: entrySeconds(
                    {
                      seconds: draft.timer.held,
                      runningSince: draft.timer.runningSince,
                    },
                    now,
                  ),
                }
              : draft,
          )
        : read.data,
    [read.data, live, now],
  );
  return data === read.data ? read : { ...read, data };
}
