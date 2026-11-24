import type { IssueStatus } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { useDataQuery } from './useDataQuery';

/** Where a page lists its issues: one of the app's lists, or an epic's issues. */
export type IssueSource = { list: IssueListView } | { epic: string };

/**
 * The status of an issue a page lists, from the page's own read (known at
 * once, nothing more fetched): its side panel's switch leads with it.
 */
export function useListedStatus(
  source: IssueSource | undefined,
  key: string | null,
): IssueStatus | undefined {
  const list = source && 'list' in source ? source.list : null;
  const epic = source && 'epic' in source ? source.epic : null;
  const listed = useDataQuery(
    'issueList',
    // Off without a list: any view will do, as nothing reads it.
    { view: list ?? 'drafts' },
    (issues) => issues.find((issue) => issue.key === key)?.status,
    { enabled: list !== null && key !== null },
  );
  const child = useDataQuery(
    'epicPage',
    { key: epic ?? '' },
    (page) => page.children.find((issue) => issue.key === key)?.status,
    { enabled: epic !== null && key !== null },
  );
  return list !== null ? listed.data : epic !== null ? child.data : undefined;
}
