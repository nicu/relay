import { useMemo } from 'react';
import type { SaveImpact } from '../../shared/rules/check';
import { groupKey } from '../../shared/tree';
import { useIssuesDetails } from '../data/useAssistantContext';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import type { RelatedView } from '../view-models/issueRail';
import { relatedView } from '../view-models/issueRow';
import { RailListContainer } from './RailListContainer';

type ImpactRow =
  | { kind: 'group'; title: string; count: number }
  | { kind: 'issue'; group: string; view: RelatedView };

/**
 * The issues a rules change moves in or out of Inbox (Re-check Inbox, a
 * rule's save question), as rails draw issues: under Come in and Leave,
 * each its status, type and key, and title. A click opens one (`onOpen`
 * first: the dialog closes); its menu is the issue's own.
 */
export function SaveImpactListContainer({
  impact,
  onOpen,
}: {
  impact: SaveImpact;
  onOpen?: () => void;
}) {
  const keys = useMemo(
    () => [...impact.comesInKeys, ...impact.leavesKeys],
    [impact],
  );
  const details = useIssuesDetails(keys);
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  // One the app doesn't hold is its key alone.
  const view = (key: string): RelatedView => {
    const issue = details.get(key)?.issue;
    return issue ? relatedView(issue) : { key, summary: '' };
  };
  const group = (title: string, of: string[]): ImpactRow[] =>
    of.length === 0
      ? []
      : [
          { kind: 'group', title, count: of.length },
          ...of.map((key) => ({
            kind: 'issue' as const,
            group: title,
            view: view(key),
          })),
        ];
  const rows = [
    ...group('Come in', impact.comesInKeys),
    ...group('Leave', impact.leavesKeys),
  ];

  return (
    <RailListContainer<ImpactRow>
      items={rows}
      getKey={(row) =>
        row.kind === 'group'
          ? groupKey(row.title)
          : `${row.group}:${row.view.key}`
      }
      getLabel={(row) => (row.kind === 'group' ? row.title : row.view.key)}
      label="Issues it moves"
      isSelectable={(row) => row.kind !== 'group'}
      renderItem={(row, state) =>
        row.kind === 'group' ? (
          <GroupHeaderPresenter
            variant="rail"
            testId={{ id: 'save-impact-group', 'data-group': row.title }}
            title={row.title}
            count={row.count}
          />
        ) : (
          <RelatedRowPresenter item={row.view} focused={state.focused} />
        )
      }
      onOpen={(row) => {
        if (row.kind !== 'issue') return;
        onOpen?.();
        void runCommand('issues.open', { key: row.view.key });
      }}
      onMenu={(row, at) => {
        if (row.kind !== 'issue') return;
        const { key } = row.view;
        void openMenu(
          issueMenu(key, entriesFor(key, { localKeys: false }), {
            fields: fieldEntries(key),
          }),
          at,
        );
      }}
    />
  );
}
