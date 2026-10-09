import { useEffect, useMemo, useRef, useState } from 'react';
import type { Issue } from '../../shared/data/models';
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
import { useDismiss } from '../hooks/useDismiss';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { useStore } from '../hooks/useStore';
import { DisplayOptionsPresenter } from '../presenters/DisplayOptionsPresenter';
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
  key: string;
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

function toViewItem(
  issue: Issue,
  now: number,
  shown: ReadonlySet<IssueProperty>,
): IssueViewItem {
  return {
    key: issue.key,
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
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());

  const displayState = useStore('issues.display');
  const display = displayFor(displayState, viewId);
  const [displayOpen, setDisplayOpen] = useState(false);
  const displayButtonRef = useRef<HTMLButtonElement>(null);
  const displayPopoverRef = useRef<HTMLDivElement>(null);

  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler('issues.toggleDisplayOptions', () =>
    setDisplayOpen((open) => !open),
  );
  useDismiss(displayOpen, [displayPopoverRef, displayButtonRef], (reason) => {
    setDisplayOpen(false);
    if (reason === 'escape') displayButtonRef.current?.focus();
  });
  // Opening moves keyboard focus into the popover.
  useEffect(() => {
    if (displayOpen) {
      displayPopoverRef.current
        ?.querySelector<HTMLElement>('[aria-checked=true], button')
        ?.focus();
    }
  }, [displayOpen]);

  const setDisplay = (change: Partial<IssueDisplay>) =>
    void runCommand('issues.setDisplay', { view: viewId, change });

  const issues = useMemo(
    () =>
      (list.data ?? []).filter(
        (issue) =>
          (!epicKey || issue.epic?.key === epicKey) &&
          (display.showSubIssues || !issue.parent),
      ),
    [list.data, epicKey, display.showSubIssues],
  );

  const groups = useMemo<IssueViewGroup[]>(() => {
    const shown = new Set(display.properties);
    return groupIssues(issues, display.grouping).map((group) => ({
      ...group,
      issues: group.issues.map((issue) => toViewItem(issue, now, shown)),
    }));
  }, [issues, display.grouping, display.properties, now]);

  const onActivate = (keys: string[]) => {
    for (const key of keys.slice(0, MAX_OPEN)) {
      void runCommand('issue.openInBrowser', { key });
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
        onSelectionChange={setSelection}
        onActivate={onActivate}
      />
    );
  } else {
    body = (
      <IssueListContainer
        groups={groups}
        selection={selection}
        onSelectionChange={setSelection}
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
          displayOpen={displayOpen}
          displayButtonRef={displayButtonRef}
          onToggleDisplay={() =>
            void runCommand('issues.toggleDisplayOptions', undefined)
          }
        />
      }
      headerPopover={
        displayOpen && (
          <DisplayOptionsPresenter
            popoverRef={displayPopoverRef}
            groupings={ISSUE_GROUPINGS}
            grouping={display.grouping}
            showSubIssues={display.showSubIssues}
            properties={ISSUE_PROPERTIES.map((property) => ({
              ...property,
              shown: display.properties.includes(property.value),
            }))}
            canReset={viewId in displayState.views}
            isDefault={
              JSON.stringify(display) === JSON.stringify(displayState.defaults)
            }
            onGroupingChange={(grouping) => setDisplay({ grouping })}
            onShowSubIssuesChange={(showSubIssues) =>
              setDisplay({ showSubIssues })
            }
            onToggleProperty={(property) =>
              void runCommand('issues.setDisplay', {
                view: viewId,
                toggleProperty: property,
              })
            }
            onReset={() =>
              void runCommand('issues.resetDisplay', { view: viewId })
            }
            onSetDefault={() =>
              void runCommand('issues.setDefaultDisplay', { view: viewId })
            }
          />
        )
      }
      body={body}
    />
  );
}
