import { useMemo } from 'react';
import type { SameFiles } from '../../shared/knowledge/evidence';
import { useIssuesByKey } from '../data/useIssuesByKey';
import { overlapIssues, overlapTags } from '../view-models/evidence';
import { IssuesViewContainer } from './IssuesPageContainer';

/**
 * An issue's Overlapping work (docs/plans/product-knowledge.md › 10): the
 * issues in progress or done whose commits changed the files its commits
 * change, as every list of issues is drawn (`IssuesViewContainer`): its
 * View menu's groupings (status group first, then epic, status, project…),
 * ordering, list or board, keys, row menus and selection. Each row's pill
 * names the file it shares.
 */
export function OverlappingWorkContainer({ work }: { work: SameFiles }) {
  const keys = useMemo(() => work.issues.map((one) => one.issue.key), [work]);
  const stored = useIssuesByKey(keys);
  // Stored issues as their lists read them, the rest as knowledge names them.
  const issues = useMemo(
    () => overlapIssues(work, stored.data),
    [work, stored.data],
  );
  const read = useMemo(
    () => ({
      ...stored,
      data: stored.status === 'loading' ? undefined : issues,
      status: stored.status === 'error' ? ('ready' as const) : stored.status,
    }),
    [stored, issues],
  );
  const tags = useMemo(() => overlapTags(work), [work]);
  return (
    <IssuesViewContainer
      viewId="overlapping-work"
      title="Overlapping work"
      read={read}
      embedded
      preferredGrouping="statusGroup"
      storageKey="relay.overlappingWork"
      loading="Loading the work on these files"
      empty={{
        title: 'No other work touches these files',
        detail: 'Issues whose commits change the same files show up here.',
      }}
      tagOf={(issue) => tags.get(issue.key)}
    />
  );
}
