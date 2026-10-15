import { useMemo } from 'react';
import { COMMANDS } from '../../shared/commands';
import {
  displayFor,
  ISSUE_GROUPINGS,
  ISSUE_PROPERTIES,
  type IssueDisplay,
} from '../../shared/issue-display';
import { groupIssues } from '../../shared/workflow';
import { useIssueList } from '../data/useIssueList';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { useMenuButton } from '../hooks/useContextMenu';
import { openIssues } from '../hooks/openIssues';
import { useStore } from '../hooks/useStore';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { KeyHintsPresenter } from '../presenters/KeyHintsPresenter';
import {
  IssuesViewHeaderPresenter,
  type IssuesViewMode,
} from '../presenters/IssuesViewHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';
import { fetchProgress } from '../view/fetchEverything';
import { toViewItem, type IssueViewGroup } from '../view/issueShape';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';

interface IssuesPageContainerProps {
  /** Which view this is (`my-work`); display options are per view. */
  viewId: string;
  title: string;
}

/** The user's assigned issues, as a grouped list or a board. */
export function IssuesPageContainer({
  viewId,
  title,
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
  const { selection, onSelectionChange, open } = useIssueSelection(viewId);
  // X, Space, ⌘↵, ⌘C and the row menu, as on every issue list.
  const listKeys = useIssueListKeys({ selection, onSelectionChange, open });

  const displayState = useStore('issues.display');
  const display = displayFor(displayState, viewId);
  const displayMenu = useMenuButton();
  const moreMenu = useMenuButton();
  const fetchAll = useStore('issues.fetchEverything');
  const progress = fetchProgress(fetchAll);

  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  const setDisplay = (change: Partial<IssueDisplay>) =>
    void runCommand('issues.setDisplay', { view: viewId, change });

  useCommandHandler('issues.openMoreMenu', () => {
    void moreMenu.show([
      {
        label: fetchAll.running
          ? `Fetching Everything… ${progress}`
          : COMMANDS['issues.fetchEverything'].title,
        enabled: !fetchAll.running,
        run: () => void runCommand('issues.fetchEverything', undefined),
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
        (issue) => display.showSubIssues || !issue.parent,
      ),
    [list.data, display.showSubIssues],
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

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  const phase = useLoaderVisible(list.status === 'loading');
  let body;
  if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader
        size="page"
        label="Loading your issues"
        detail="Fetching from Jira"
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
  } else {
    body = (
      <KeyedListLayout
        list={
          mode === 'board' ? (
            <IssueBoardContainer
              groups={groups}
              selection={selection}
              onSelectionChange={onSelectionChange}
              onActivate={onActivate}
              onIssueMenu={listKeys.onIssueMenu}
              onKeyDown={listKeys.onKeyDown}
            />
          ) : (
            <IssueListContainer
              groups={groups}
              selection={selection}
              onSelectionChange={onSelectionChange}
              collapsed={collapsed}
              onCollapsedChange={setCollapsed}
              onActivate={onActivate}
              onIssueMenu={listKeys.onIssueMenu}
              onKeyDown={listKeys.onKeyDown}
              flat={display.grouping === 'none'}
            />
          )
        }
        keys={<KeyHintsPresenter hints={listKeys.hints} />}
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
            fetchAll.running
              ? `Fetching everything · ${progress.toLowerCase()}`
              : fetchAll.error
          }
        />
      }
      body={body}
    />
  );
}
