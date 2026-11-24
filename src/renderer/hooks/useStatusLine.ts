import { useMemo } from 'react';
import type { IssueListView } from '../../shared/data/queries';
import type { StatusLine } from '../../shared/epic-timeline';
import { statusOrder } from '../../shared/workflow';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { useStatusHistory } from '../data/useStatusHistory';

/** None until the read arrives. */
const NO_HISTORY = {};

/**
 * A burn-up's status line (View › Burn-up Line, `status`) over a page's
 * issues (`list`: `epic:KEY`, `project:PAY`), for `epicTimeline`: their
 * changelogs, read only while a status is chosen, and the projects'
 * workflows. Undefined while none is.
 */
export function useStatusLine(
  list: IssueListView,
  status: string | null,
): StatusLine | undefined {
  const history = useStatusHistory(list, status !== null).data ?? NO_HISTORY;
  const statuses = useProjectStatuses().data;
  return useMemo(
    () =>
      status !== null && statuses
        ? { status, history, statuses, order: statusOrder(statuses) }
        : undefined,
    [status, history, statuses],
  );
}
