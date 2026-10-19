import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { formatDayTitle } from '../../shared/format';
import type { IssueProperty } from '../../shared/issue-display';
import { useIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { useMenuButton } from '../hooks/useContextMenu';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { openIssues } from '../hooks/openIssues';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { KeyHintsPresenter } from '../presenters/KeyHintsPresenter';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueListContainer } from './IssueListContainer';
import { toViewItem, type IssueViewGroup } from '../view/issueShape';

const VIEW_ID = 'searched';
/** What a row shows: the issue's epic and parent, and how long since it changed. */
const SHOWN = new Set<IssueProperty>(['epic', 'parent', 'updated']);

const dayOf = (at: number) => {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

/** Today, Yesterday, then `Mon, 5 Oct`: when each issue was found or last opened. */
function groupByDay(issues: Issue[], now: number) {
  const groups = new Map<number, Issue[]>();
  for (const issue of issues) {
    const day = dayOf(issue.openedAt ?? issue.updatedAt).getTime();
    groups.set(day, [...(groups.get(day) ?? []), issue]);
  }
  return [...groups].map(([day, members]) => ({
    day,
    title: formatDayTitle(day, now),
    issues: members,
  }));
}

/**
 * Searched for: issues looked up in Jira from ⌘K, newest first by when they
 * were found or last opened, grouped by day. Each stays a month after it was
 * last opened; the user can remove them sooner.
 */
export function SearchedPageContainer() {
  const list = useIssueList('searched');
  const now = useNow();
  const moreMenu = useMenuButton();
  const remove = useMutation('issuesRemoveSearched');
  const clear = useMutation('issuesClearSearched');
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'jiraAssistant.searched.collapsed',
    [],
  );
  const { selection, onSelectionChange, open } = useIssueSelection(VIEW_ID);
  // X, Space, ⌘↵, ⌘C and the row menu, as on every issue list.
  const listKeys = useIssueListKeys({ selection, onSelectionChange, open });

  const issues = list.data ?? [];
  const selected = issues.filter((issue) => selection.has(issue.key));
  usePaletteContext(
    selected.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: selected.length,
          key: selected[0].key,
          type: selected[0].type,
          title: selected[0].summary,
          issueKeys: selected.map((issue) => issue.key),
        },
  );

  const groups = useMemo<IssueViewGroup[]>(
    () =>
      groupByDay(issues, now).map((group) => ({
        id: `day:${group.day}`,
        title: group.title,
        marker: { kind: 'dot', tone: 'muted' },
        issues: group.issues.map((issue) => toViewItem(issue, now, SHOWN)),
      })),
    [issues, now],
  );

  // The issue's entries, then Remove: on the selection when the row is in
  // it, else on the row.
  const onIssueMenu = (key: string, at?: { x: number; y: number }) => {
    const keys = selection.has(key) ? [...selection] : [key];
    listKeys.onIssueMenu(key, at, [
      {
        label:
          keys.length === 1
            ? 'Remove from Searched for'
            : `Remove ${keys.length} Issues from Searched for`,
        run: () => void remove.run({ keys }),
      },
    ]);
  };

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  const body =
    list.status === 'loading' ? null : issues.length === 0 ? (
      <MessagePresenter
        title="Nothing searched for"
        detail="Issues you look up in Jira from ⌘K show up here, for a month after you last open them."
        tone="quiet"
      />
    ) : (
      <KeyedListLayout
        list={
          <IssueListContainer
            groups={groups}
            selection={selection}
            onSelectionChange={onSelectionChange}
            collapsed={collapsed}
            onCollapsedChange={setCollapsed}
            onActivate={onActivate}
            onIssueMenu={onIssueMenu}
            onKeyDown={listKeys.onKeyDown}
          />
        }
        keys={<KeyHintsPresenter hints={listKeys.hints} />}
      />
    );

  return (
    <IssuesViewLayout
      header={
        <IssuesViewHeaderPresenter
          title="Searched for"
          count={list.data ? issues.length : undefined}
          moreOpen={moreMenu.open}
          moreButtonRef={moreMenu.buttonRef}
          onOpenMore={() =>
            void moreMenu.show([
              {
                label: 'Clear Searched for',
                enabled: issues.length > 0,
                run: () => void clear.run({}),
              },
            ])
          }
        />
      }
      body={body}
    />
  );
}
