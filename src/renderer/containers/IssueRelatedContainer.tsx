import type { IssueWebLink, RelatedIssue } from '../../shared/data/models';
import { commandEntry } from '../view-models/commandEntry';
import { relatedGroups } from '../../shared/issue-relations';
import { groupKey } from '../../shared/tree';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import { useIssueFieldMenus } from '../hooks/useIssueFieldMenus';
import { useWebLinks } from '../hooks/useWebLinks';
import { issueMenu, useIssueEntries } from '../hooks/useIssueLinks';
import { IssueRelatedPresenter } from '../presenters/IssueRelatedPresenter';
import { LinkRowPresenter } from '../presenters/LinkRowPresenter';
import type { LinkView, RelatedView } from '../view-models/issueRail';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { RelatedRowPresenter } from '../presenters/RelatedRowPresenter';
import { relatedView } from '../view-models/issueRow';
import { syncMarkView } from '../view-models/syncStatus';
import { RailListContainer } from './RailListContainer';

/** A row of Linked work: a group's name, an issue in it, or a web link. */
type RelatedRow =
  | { kind: 'group'; title: string; count: number }
  | { kind: 'issue'; group: string; item: RelatedIssue; view: RelatedView }
  | { kind: 'link'; view: LinkView };

const WEB_LINKS = 'Web links';

/**
 * An issue's Linked work, as Jira has it: its issues grouped by how each
 * relates (Parent, Subtasks, Blocked by, Blocks, …; what's still open
 * first), then its Web links (Jira's remote links). A click opens one; an
 * issue's menu is the issue's own plus Remove link for a link, a web
 * link's Open and Copy; + links another issue (`issues.addRelation`). In
 * the rail (`panel` off) or under the description in the issue panel. What
 * Relay finds that Jira doesn't hold is Connections'.
 */
export function IssueRelatedContainer({
  issueKey,
  related,
  webLinks,
  panel,
}: {
  issueKey: string;
  related: RelatedIssue[];
  /** The issue's web links; only Jira's are drawn here. */
  webLinks: readonly IssueWebLink[];
  panel?: boolean;
}) {
  const jiraLinks = webLinks.filter((link) => link.source === 'jira');
  const links = useWebLinks(issueKey, jiraLinks);
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();

  const rows: RelatedRow[] = relatedGroups(related).flatMap((group) => [
    { kind: 'group' as const, title: group.title, count: group.items.length },
    ...group.items.map((item) => ({
      kind: 'issue' as const,
      group: group.title,
      item,
      view: { ...relatedView(item), sync: syncMarkView('link', item) },
    })),
  ]);
  if (links.views.length > 0)
    rows.push(
      { kind: 'group', title: WEB_LINKS, count: links.views.length },
      ...links.views.map((view) => ({ kind: 'link' as const, view })),
    );

  return (
    <IssueRelatedPresenter
      panel={panel}
      count={related.length + links.views.length}
      onAdd={() => void runCommand('issues.addRelation', { key: issueKey })}
      list={
        <RailListContainer<RelatedRow>
          items={rows}
          getKey={(row) =>
            row.kind === 'group'
              ? groupKey(row.title)
              : row.kind === 'link'
                ? `link:${row.view.id}`
                : `${row.group}:${row.item.key}`
          }
          getLabel={(row) =>
            row.kind === 'group'
              ? row.title
              : row.kind === 'link'
                ? row.view.title
                : row.item.key
          }
          label="Linked work"
          isSelectable={(row) => row.kind !== 'group'}
          renderItem={(row, state) =>
            row.kind === 'group' ? (
              <GroupHeaderPresenter
                variant="rail"
                testId={{ id: 'related-group', 'data-group': row.title }}
                title={row.title}
                count={row.count}
              />
            ) : row.kind === 'link' ? (
              <LinkRowPresenter link={row.view} focused={state.focused} />
            ) : (
              <RelatedRowPresenter item={row.view} focused={state.focused} />
            )
          }
          onOpen={(row) => {
            if (row.kind === 'issue')
              void runCommand('issues.open', { key: row.item.key });
            if (row.kind === 'link') links.open(row.view);
          }}
          onMenu={(row, at) => {
            if (row.kind === 'link') return links.menu(row.view, at);
            if (row.kind !== 'issue') return;
            const { key, linkId } = row.item;
            void openMenu(
              issueMenu(key, entriesFor(key, { localKeys: false }), {
                fields: fieldEntries(key),
                actions: linkId
                  ? [
                      commandEntry(
                        'issues.removeRelation',
                        () =>
                          void runCommand('issues.removeRelation', {
                            key: issueKey,
                            otherKey: key,
                            id: linkId,
                          }),
                      ),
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
