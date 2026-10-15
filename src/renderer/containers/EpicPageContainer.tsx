import { useMemo, type ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { formatPoints } from '../../shared/epic';
import { dayStart } from '../../shared/calendar';
import { formatDayTitle, plural } from '../../shared/format';
import { leadParagraph } from '../../shared/markdown';
import {
  EPIC_BOARD_COLUMNS,
  EPIC_COLUMNS,
  epicTone,
  groupIssues,
  statusView,
} from '../../shared/workflow';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { IssueUnavailablePresenter } from '../presenters/IssueUnavailablePresenter';
import { openIssues } from '../hooks/openIssues';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { IssueTabsPresenter } from '../presenters/IssueTabsPresenter';
import { KeyHintsPresenter } from '../presenters/KeyHintsPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader, type PanelTab } from '../primitives';
import { toViewItem, type IssueViewGroup } from '../view/issueShape';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

type EpicTab = 'issues' | 'board';

/**
 * An epic's own page, in its tab: the breadcrumb, title, summary, labels and
 * progress over its issues (all of them, from Jira) as a grouped list or a
 * board. Its Releases, Details, Development and Links
 * are the right panel (`IssueRailContainer`).
 */
export function EpicPageContainer({
  issueKey,
  details,
  header,
}: {
  issueKey: string;
  details: IssueDetails;
  header: ReactNode;
}) {
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const [stored, setTab] = usePersistentState<EpicTab>(
    'jiraAssistant.epic.tab',
    'issues',
  );
  // A tab no longer offered (Activity) reads as Issues.
  const tab: EpicTab = stored === 'board' ? 'board' : 'issues';
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'jiraAssistant.epic.collapsed',
    [],
  );
  // The tabs are the view commands, as My work's list and board are.
  useCommandHandler('issues.showList', () => setTab('issues'));
  useCommandHandler('issues.showBoard', () => setTab('board'));
  const showTab = (next: EpicTab) =>
    void runCommand(
      next === 'issues' ? 'issues.showList' : 'issues.showBoard',
      undefined,
    );
  // The selected issue shows in the right panel (EpicPanelContainer).
  const { selection, onSelectionChange, open } = useIssueSelection(
    epicCursorView(issueKey),
  );
  // X, Space, ⌘↵, ⌘C and the row and card menus, as on every issue list.
  // Peek shows the issue in this page's right panel.
  const [, setIssueCursor] = useIssueCursor();
  const listKeys = useIssueListKeys({
    selection,
    onSelectionChange,
    open,
    peek: (key) => {
      void runCommand('tabs.visit', { key });
      setIssueCursor({ view: epicCursorView(issueKey), key });
      void runCommand('view.showInspector', undefined);
      void runCommand('epic.showIssuePanel', undefined);
    },
  });

  const children = useMemo(() => epic.data?.children ?? [], [epic.data]);
  const progress = epic.data?.progress;
  const { issue } = details;

  // The command palette offers issue commands for the selected issues.
  const selected = children.filter((child) => selection.has(child.key));
  usePaletteContext(
    selected.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: selected.length,
          key: selected[0].key,
          title: selected[0].summary,
          issueKeys: selected.map((child) => child.key),
        },
  );

  // The shown tab's groups, by status in its columns.
  const groups = useMemo<IssueViewGroup[]>(
    () =>
      groupIssues(
        children,
        'status',
        tab === 'board' ? EPIC_BOARD_COLUMNS : EPIC_COLUMNS,
      ).map((group) => ({
        ...group,
        issues: group.issues.map((child) => toViewItem(child, now, new Set())),
      })),
    [children, tab, now],
  );

  const tabs: PanelTab<EpicTab>[] = [
    {
      value: 'issues',
      label: 'Issues',
      count: epic.data ? children.length : undefined,
    },
    { value: 'board', label: 'Board' },
  ];

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  // Its issues never fetched: the issue page's loader carries on while they
  // come (one loader, `issue:KEY`); else why they aren't here, in its place.
  const never = epic.syncedAt === null && children.length === 0;
  const phase = useLoaderVisible(epicIssuesLoading(epic), `issue:${issueKey}`);
  if (phase !== 'content') {
    return (
      <>
        {header}
        {phase === 'loader' && (
          <Loader
            size="page"
            label="Loading issue"
            detail="Fetching from Jira"
          />
        )}
      </>
    );
  }
  if (never) {
    return (
      <>
        {header}
        <IssueUnavailablePresenter issueKey={issueKey} error={epic.error} />
      </>
    );
  }

  let body: ReactNode;
  if (children.length === 0) {
    body = (
      <MessagePresenter
        title="No issues in this epic"
        detail={epic.error ?? 'Issues added to it in Jira show up here.'}
        tone={epic.error ? 'error' : 'quiet'}
      />
    );
  } else if (tab === 'board') {
    body = (
      <IssueBoardContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onActivate={onActivate}
        onIssueMenu={listKeys.onIssueMenu}
        onKeyDown={listKeys.onKeyDown}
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
        onIssueMenu={listKeys.onIssueMenu}
        onKeyDown={listKeys.onKeyDown}
        outerScroll
      />
    );
  }

  // `10 issues · 27 pts`; points only when some issue has them.
  const size =
    epic.data && children.length > 0
      ? [
          plural(children.length, 'issue'),
          progress?.unit === 'points' && `${formatPoints(progress.total)} pts`,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;

  return (
    <EpicPageLayout
      header={header}
      head={
        <EpicHeadPresenter
          title={issue.summary || issueKey}
          tone={epicTone(issueKey)}
          summary={leadParagraph(details.description ?? '')}
          linkFor={linkFor}
        />
      }
      labels={
        <IssueLabelsPresenter
          status={statusView(issue.status)}
          assignee={details.assignee}
          assigneeRole="Lead"
          target={
            details.dueDate
              ? formatDayTitle(dayStart(details.dueDate), now, {
                  otherYear: true,
                })
              : undefined
          }
          fixVersions={details.fixVersions}
          size={size}
        />
      }
      progress={
        progress &&
        progress.total > 0 && (
          <EpicProgressPresenter
            label={`${Math.round(progress.done * 100)}% done`}
            percent={`${Math.round(progress.done * 100)}%`}
            // To do is the track the others leave.
            segments={progress.buckets
              .filter((part) => part.bucket !== 'todo')
              .map((part) => ({
                key: part.bucket,
                tone: part.tone,
                fraction: part.amount / progress.total,
              }))}
            legend={progress.buckets.map((part, index) => ({
              key: part.bucket,
              tone: part.bucket === 'todo' ? 'track' : part.tone,
              // `Done 5 pts · Review 3`: the unit once, on the first.
              label: `${part.label} ${formatPoints(part.amount)}${
                index === 0 && progress.unit === 'points' ? ' pts' : ''
              }`,
            }))}
          />
        )
      }
      tabs={
        <IssueTabsPresenter<EpicTab>
          tabs={tabs}
          value={tab}
          page
          flush
          onChange={showTab}
        />
      }
      body={body}
      keys={children.length > 0 && <KeyHintsPresenter hints={listKeys.hints} />}
      fit={tab === 'board' ? 'fill' : 'flow'}
    />
  );
}
