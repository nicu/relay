import { useEffect, useMemo, useState } from 'react';
import type { Issue } from '../../shared/data/models';
import type { IssueProperty } from '../../shared/issue-display';
import { useIssueList } from '../data/useIssueList';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueListContainer } from './IssueListContainer';
import { toViewItem, type IssueViewGroup } from './IssuesPageContainer';

const VIEW_ID = 'searched';
/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_OPEN = 5;
/** What a row shows: the issue's epic and parent, and how long since it changed. */
const SHOWN = new Set<IssueProperty>(['epic', 'parent', 'updated']);

const dayTitle = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const dayOf = (at: number) => {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

/** Today, Yesterday, then `Mon, 5 Oct`: when each issue was found or last opened. */
function groupByDay(issues: Issue[], now: number) {
  const today = dayOf(now).getTime();
  const yesterday = dayOf(today - 1).getTime();
  const groups = new Map<number, Issue[]>();
  for (const issue of issues) {
    const day = dayOf(issue.openedAt ?? issue.updatedAt).getTime();
    groups.set(day, [...(groups.get(day) ?? []), issue]);
  }
  return [...groups].map(([day, members]) => ({
    day,
    title:
      day === today
        ? 'Today'
        : day === yesterday
          ? 'Yesterday'
          : dayTitle.format(new Date(day)),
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
  const openMenu = useContextMenu();
  const moreMenu = useMenuButton();
  const remove = useMutation('issuesRemoveSearched');
  const clear = useMutation('issuesClearSearched');
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'jiraAssistant.searched.collapsed',
    [],
  );
  const [cursor, setCursor] = useIssueCursor();
  const [selection, setSelection] = useState<ReadonlySet<string>>(() =>
    cursor.view === VIEW_ID && cursor.key ? new Set([cursor.key]) : new Set(),
  );
  useEffect(() => {
    if (cursor.view !== VIEW_ID || !cursor.key) return;
    if (!selection.has(cursor.key)) setSelection(new Set([cursor.key]));
  }, [cursor]);
  const onSelectionChange = (next: ReadonlySet<string>) => {
    setSelection(next);
    const current = cursor.view === VIEW_ID ? cursor.key : null;
    const key =
      next.size === 0
        ? null
        : current && next.has(current)
          ? current
          : [...next][next.size - 1];
    setCursor({ view: VIEW_ID, key });
  };

  const issues = list.data ?? [];
  const selected = issues.filter((issue) => selection.has(issue.key));
  usePaletteContext(
    selected.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: selected.length,
          key: selected[0].key,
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

  // Right-click acts on the selection when the row is in it, else on the row.
  const onIssueMenu = (key: string, at?: { x: number; y: number }) => {
    const keys = selection.has(key) ? [...selection] : [key];
    void openMenu(
      [
        {
          label:
            keys.length === 1
              ? 'Remove from Searched for'
              : `Remove ${keys.length} Issues from Searched for`,
          run: () => void remove.run({ keys }),
        },
      ],
      at,
    );
  };

  const onActivate = (keys: string[]) => {
    // Enter / double-click: each issue's page, in a tab.
    for (const key of keys.slice(0, MAX_OPEN)) {
      void runCommand('issue.open', { key });
    }
  };

  const body =
    list.status === 'loading' ? null : issues.length === 0 ? (
      <MessagePresenter
        title="Nothing searched for"
        detail="Issues you look up in Jira from ⌘K show up here, for a month after you last open them."
        tone="quiet"
      />
    ) : (
      <IssueListContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        onActivate={onActivate}
        onIssueMenu={onIssueMenu}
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
