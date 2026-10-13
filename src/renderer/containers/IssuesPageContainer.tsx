import { useEffect, useMemo, useState } from 'react';
import type { Issue } from '../../shared/data/models';
import { COMMANDS } from '../../shared/commands';
import { formatAge } from '../../shared/format';
import {
  displayFor,
  ISSUE_GROUPINGS,
  ISSUE_PROPERTIES,
  type IssueDisplay,
  type IssueProperty,
} from '../../shared/issue-display';
import {
  epicTone,
  groupIssues,
  statusKind,
  type EpicTone,
  type GroupMarker,
  type StatusKind,
} from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueCursor } from '../hooks/useIssueCursor';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import {
  IssuesViewHeaderPresenter,
  type IssuesViewMode,
} from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

/** An issue shaped for rows and cards. */
export interface IssueViewItem {
  issueKey: string;
  title: string;
  status: StatusKind;
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  age?: string;
}

export interface IssueViewGroup {
  id: string;
  title: string;
  marker: GroupMarker;
  issues: IssueViewItem[];
}

/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_OPEN = 5;

export function toViewItem(
  issue: Issue,
  now: number,
  shown: ReadonlySet<IssueProperty>,
): IssueViewItem {
  return {
    issueKey: issue.key,
    title: issue.summary,
    status: statusKind(issue.status),
    parentKey: shown.has('parent') ? issue.parent?.key : undefined,
    epic:
      shown.has('epic') && issue.epic
        ? {
            name: issue.epic.summary || issue.epic.key,
            tone: epicTone(issue.epic.key),
          }
        : undefined,
    age: shown.has('updated') ? formatAge(issue.updatedAt, now) : undefined,
  };
}

interface IssuesPageContainerProps {
  /** Which view this is (`needs-me`, `epic:ONE-12`); display options are per view. */
  viewId: string;
  title: string;
  /** Only issues in this epic. */
  epicKey?: string;
}

/** The user's assigned issues, as a grouped list or a board. */
export function IssuesPageContainer({
  viewId,
  title,
  epicKey,
}: IssuesPageContainerProps) {
  const list = useIssueList('assigned');
  const now = useNow();
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    'jiraAssistant.issues.mode',
    'list',
  );
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'jiraAssistant.issues.collapsed',
    [],
  );
  // The open issue (the right panel's) is the selected one; it survives
  // leaving the page and coming back, and `issue.open` can set it.
  const [cursor, setCursor] = useIssueCursor();
  const [selection, setSelection] = useState<ReadonlySet<string>>(() =>
    cursor.view === viewId && cursor.key ? new Set([cursor.key]) : new Set(),
  );
  useEffect(() => {
    if (cursor.view !== viewId || !cursor.key) return;
    if (!selection.has(cursor.key)) setSelection(new Set([cursor.key]));
  }, [cursor]);
  const onSelectionChange = (next: ReadonlySet<string>) => {
    setSelection(next);
    const current = cursor.view === viewId ? cursor.key : null;
    // Several selected: keep the open one if it's still among them.
    const key =
      next.size === 0
        ? null
        : current && next.has(current)
          ? current
          : [...next][next.size - 1];
    setCursor({ view: viewId, key });
  };

  const displayState = useStore('issues.display');
  const display = displayFor(displayState, viewId);
  const displayMenu = useMenuButton();
  const moreMenu = useMenuButton();
  const detailsFetch = useStore('issues.detailsFetch');

  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  const setDisplay = (change: Partial<IssueDisplay>) =>
    void runCommand('issues.setDisplay', { view: viewId, change });

  useCommandHandler('issues.openMoreMenu', () => {
    void moreMenu.show([
      {
        label: detailsFetch.running
          ? `Fetching Details… ${detailsFetch.done} / ${detailsFetch.total}`
          : COMMANDS['issues.fetchDetails'].title,
        enabled: !detailsFetch.running,
        run: () => void runCommand('issues.fetchDetails', undefined),
      },
      { separator: true },
      {
        label: COMMANDS['issues.refresh'].title,
        run: () => void runCommand('issues.refresh', undefined),
      },
    ]);
  });

  useCommandHandler('issues.toggleDisplayOptions', () => {
    void displayMenu.show([
      { header: 'Grouping' },
      ...ISSUE_GROUPINGS.map(({ value, label }) => ({
        label,
        checked: display.grouping === value,
        run: () => setDisplay({ grouping: value }),
      })),
      { separator: true },
      {
        label: 'Show Sub-issues',
        checked: display.showSubIssues,
        run: () => setDisplay({ showSubIssues: !display.showSubIssues }),
      },
      { separator: true },
      { header: 'Display properties' },
      ...ISSUE_PROPERTIES.map(({ value, label }) => ({
        label,
        checked: display.properties.includes(value),
        run: () =>
          void runCommand('issues.setDisplay', {
            view: viewId,
            toggleProperty: value,
          }),
      })),
      { separator: true },
      {
        label: 'Reset',
        enabled: viewId in displayState.views,
        run: () => void runCommand('issues.resetDisplay', { view: viewId }),
      },
      {
        label: 'Set as Default',
        enabled:
          JSON.stringify(display) !== JSON.stringify(displayState.defaults),
        run: () =>
          void runCommand('issues.setDefaultDisplay', { view: viewId }),
      },
    ]);
  });

  const issues = useMemo(
    () =>
      (list.data ?? []).filter(
        (issue) =>
          (!epicKey || issue.epic?.key === epicKey) &&
          (display.showSubIssues || !issue.parent),
      ),
    [list.data, epicKey, display.showSubIssues],
  );

  // The command palette offers issue commands for the selected issues.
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

  const groups = useMemo<IssueViewGroup[]>(() => {
    const shown = new Set(display.properties);
    return groupIssues(issues, display.grouping).map((group) => ({
      ...group,
      issues: group.issues.map((issue) => toViewItem(issue, now, shown)),
    }));
  }, [issues, display.grouping, display.properties, now]);

  const onActivate = (keys: string[]) => {
    // Enter / double-click: each issue's page, in a tab.
    for (const key of keys.slice(0, MAX_OPEN)) {
      void runCommand('issue.open', { key });
    }
  };

  let body;
  if (list.status === 'loading') {
    body = (
      <MessagePresenter
        title="Loading your issues…"
        detail="Fetching them from Jira for the first time."
      />
    );
  } else if (list.status === 'error' && !list.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load issues"
        detail={list.error}
        tone="error"
      />
    );
  } else if (issues.length === 0) {
    body = (
      <MessagePresenter
        title="Nothing assigned to you"
        detail={list.error ?? 'Issues assigned to you in Jira show up here.'}
        tone={list.error ? 'error' : 'quiet'}
      />
    );
  } else if (mode === 'board') {
    body = (
      <IssueBoardContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onActivate={onActivate}
      />
    );
  } else {
    body = (
      <IssueListContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        onActivate={onActivate}
        flat={display.grouping === 'none'}
      />
    );
  }

  return (
    <IssuesViewLayout
      header={
        <IssuesViewHeaderPresenter
          title={title}
          count={list.data ? issues.length : undefined}
          mode={mode}
          onModeChange={(next) =>
            void runCommand(
              next === 'list' ? 'issues.showList' : 'issues.showBoard',
              undefined,
            )
          }
          displayOpen={displayMenu.open}
          displayButtonRef={displayMenu.buttonRef}
          onToggleDisplay={() =>
            void runCommand('issues.toggleDisplayOptions', undefined)
          }
          moreOpen={moreMenu.open}
          moreButtonRef={moreMenu.buttonRef}
          onOpenMore={() => void runCommand('issues.openMoreMenu', undefined)}
          status={
            detailsFetch.running
              ? `Fetching details ${detailsFetch.done} / ${detailsFetch.total}`
              : detailsFetch.error
          }
        />
      }
      body={body}
    />
  );
}
