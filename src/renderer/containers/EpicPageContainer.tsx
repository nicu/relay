import { useMemo, useState, type ReactNode } from 'react';
import type { InboxEvent } from '../../shared/data/inbox';
import type { IssueDetails } from '../../shared/data/queries';
import { formatPoints } from '../../shared/epic';
import { dayStart } from '../../shared/calendar';
import { formatDayTitle, plural } from '../../shared/format';
import { commentIdOf } from '../../shared/inbox-text';
import { leadParagraph } from '../../shared/markdown';
import {
  EPIC_BOARD_COLUMNS,
  EPIC_COLUMNS,
  epicTone,
  groupIssues,
  statusView,
  type IssueColumn,
} from '../../shared/workflow';
import { useEpicPage } from '../data/useEpicPage';
import { openIssues } from '../hooks/openIssues';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { useIssueSeen } from '../hooks/useIssueSeen';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { useStore } from '../hooks/useStore';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { IssueTabsPresenter } from '../presenters/IssueTabsPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { PanelTab } from '../primitives';
import { toViewItem, type IssueViewGroup } from '../view/issueShape';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

type EpicTab = 'issues' | 'board' | 'activity';

/** Activity shows this many changes before "Show earlier". */
const RECENT = 50;

/**
 * An epic's own page, in its tab: the breadcrumb, title, summary, labels and
 * progress over its issues (all of them, from Jira) as a grouped list or a
 * board, and its own activity. Its Releases, Details, Development and Links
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
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
  const { keepDays } = useStore('app.preferences');
  const [tab, setTab] = usePersistentState<EpicTab>(
    'jiraAssistant.epic.tab',
    'issues',
  );
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'jiraAssistant.epic.collapsed',
    [],
  );
  const [shownAll, setShownAll] = useState(false);
  // The tabs are the view commands, as My work's list and board are.
  useCommandHandler('issues.showList', () => setTab('issues'));
  useCommandHandler('issues.showBoard', () => setTab('board'));
  useCommandHandler('epic.showActivity', () => setTab('activity'));
  const showTab = (next: EpicTab) =>
    void runCommand(
      next === 'issues'
        ? 'issues.showList'
        : next === 'board'
          ? 'issues.showBoard'
          : 'epic.showActivity',
      undefined,
    );
  const viewId = `epic:${issueKey}`;
  const { selection, onSelectionChange } = useIssueSelection(viewId);
  // Changes after this are new; leaving the epic marks it seen.
  const seenAt = useIssueSeen(issueKey, details.seenAt);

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

  const groupsBy = (columns: IssueColumn[]): IssueViewGroup[] =>
    groupIssues(children, 'status', columns).map((group) => ({
      ...group,
      issues: group.issues.map((child) => toViewItem(child, now, new Set())),
    }));

  // A row's or card's menu: the issue's own entries, as on any issue key.
  const onIssueMenu = (key: string, at?: { x: number; y: number }) =>
    void openMenu(issueMenu(key, entriesFor(key), { peek: false }), at);

  const activity = details.activity;
  const eventIsNew = (event: InboxEvent) =>
    seenAt !== null && !event.self && event.at > seenAt;

  const tabs: PanelTab<EpicTab>[] = [
    {
      value: 'issues',
      label: 'Issues',
      count: epic.data ? children.length : undefined,
    },
    { value: 'board', label: 'Board' },
    {
      value: 'activity',
      label: 'Activity',
      count: activity.length,
      dot: activity.some(eventIsNew),
    },
  ];

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  let body: ReactNode;
  if (tab === 'activity') {
    const from =
      activity.length > RECENT && !shownAll ? activity.length - RECENT : 0;
    body = (
      <IssueThreadPresenter
        state="ready"
        entries={activity
          .slice(from)
          .reverse()
          .map((event) => (
            <ActivityEntryContainer
              key={event.id}
              issueKey={issueKey}
              entry={{
                kind: 'event',
                event,
                issueType: issue.type,
                comment: details.comments.find(
                  (comment) => comment.id === commentIdOf(event),
                ),
              }}
              now={now}
              unread={eventIsNew(event)}
            />
          ))}
        empty={`No activity in the last ${keepDays} days.`}
        earlier={
          from > 0
            ? {
                label: `Show ${plural(from, 'earlier change')}`,
                onShow: () => setShownAll(true),
              }
            : undefined
        }
      />
    );
  } else if (epic.status === 'loading') {
    body = (
      <MessagePresenter
        title="Loading the epic’s issues…"
        detail="Fetching them from Jira for the first time."
      />
    );
  } else if (epic.status === 'error' && !epic.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load the epic’s issues"
        detail={epic.error}
        tone="error"
      />
    );
  } else if (children.length === 0 && epic.syncedAt === null) {
    body = (
      <MessagePresenter
        title="The epic’s issues aren’t here yet"
        detail={epic.error ?? 'They load from Jira once it’s reachable.'}
        tone={epic.error ? 'error' : 'quiet'}
      />
    );
  } else if (children.length === 0) {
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
        groups={groupsBy(EPIC_BOARD_COLUMNS)}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onActivate={onActivate}
        onIssueMenu={onIssueMenu}
      />
    );
  } else {
    body = (
      <IssueListContainer
        groups={groupsBy(EPIC_COLUMNS)}
        selection={selection}
        onSelectionChange={onSelectionChange}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        onActivate={onActivate}
        onIssueMenu={onIssueMenu}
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
      fit={tab === 'activity' ? 'padded' : tab === 'board' ? 'fill' : 'flow'}
    />
  );
}
