import type { RelatedIssue } from '../../shared/data/models';
import { relatedGroups } from '../../shared/issue-relations';
import { groupKey } from '../../shared/tree';
import { statusKind } from '../../shared/workflow';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import {
  IssueRelatedPresenter,
  RelatedGroupPresenter,
  RelatedRowPresenter,
  type RelatedView,
} from '../presenters/IssueRailPresenter';
import { issueTypeView } from '../view-models/issueRow';
import { syncMarkView } from '../view-models/syncStatus';
import { RailListContainer } from './RailListContainer';

/** A row of Related's list: a group's name, or an issue in it. */
type RelatedRow =
  | { kind: 'group'; title: string; count: number }
  | { kind: 'issue'; group: string; item: RelatedIssue; view: RelatedView };

/**
 * An issue's Related, grouped by how each relates (Parent, Subtasks,
 * Blocked by, Blocks, …; what's still open first): a click opens one, its
 * menu is the issue's own plus Remove link for a link, and + links another
 * (`issue.addRelation`). In the rail (`panel` off) or under the
 * description in the issue panel.
 */
export function IssueRelatedContainer({
  issueKey,
  related,
  panel,
}: {
  issueKey: string;
  related: RelatedIssue[];
  panel?: boolean;
}) {
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const rows: RelatedRow[] = relatedGroups(related).flatMap((group) => [
    { kind: 'group' as const, title: group.title, count: group.items.length },
    ...group.items.map((item) => ({
      kind: 'issue' as const,
      group: group.title,
      item,
      view: {
        key: item.key,
        summary: item.summary,
        status: statusKind(item.status),
        type: issueTypeView(item.type),
        sync: syncMarkView('link', item),
      },
    })),
  ]);

  return (
    <IssueRelatedPresenter
      panel={panel}
      count={related.length}
      onAdd={() => void runCommand('issue.addRelation', { key: issueKey })}
      list={
        <RailListContainer<RelatedRow>
          items={rows}
          getKey={(row) =>
            row.kind === 'group'
              ? groupKey(row.title)
              : `${row.group}:${row.item.key}`
          }
          getLabel={(row) => (row.kind === 'group' ? row.title : row.item.key)}
          label="Related"
          isSelectable={(row) => row.kind === 'issue'}
          renderItem={(row, state) =>
            row.kind === 'group' ? (
              <RelatedGroupPresenter title={row.title} count={row.count} />
            ) : (
              <RelatedRowPresenter item={row.view} focused={state.focused} />
            )
          }
          onOpen={(row) => {
            if (row.kind === 'issue')
              void runCommand('issue.open', { key: row.item.key });
          }}
          onMenu={(row, at) => {
            if (row.kind !== 'issue') return;
            const { key, linkId } = row.item;
            void openMenu(
              issueMenu(key, entriesFor(key, { localKeys: false }), {
                fields: fieldEntries(key),
                actions: linkId
                  ? [
                      {
                        label: 'Remove link',
                        run: () =>
                          void runCommand('issue.removeRelation', {
                            key: issueKey,
                            otherKey: key,
                            id: linkId,
                          }),
                      },
                    ]
                  : [],
              }),
              at,
            );
          }}
        />
      }
    />
  );
}
