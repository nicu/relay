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
  type IssueColumn,
} from '../../shared/workflow';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { openIssues } from '../hooks/openIssues';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu } from '../hooks/useContextMenu';
import {
  issueMenu,
  useIssueEntries,
  useIssueLinks,
} from '../hooks/useIssueLinks';
import { epicCursorView } from '../hooks/useIssueCursor';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { IssueTabsPresenter } from '../presenters/IssueTabsPresenter';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { PanelTab } from '../primitives';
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
  name,
  error,
  header,
}: {
  issueKey: string;
  /** Null until the epic's own row is stored: its page shows what's known. */
  details: IssueDetails | null;
  /** Its summary, as stored or as its issues know it. */
  name: string;
  /** Why its own row couldn't be read. */
  error?: string;
  header: ReactNode;
}) {
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const entriesFor = useIssueEntries();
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
  const { selection, onSelectionChange } = useIssueSelection(
    epicCursorView(issueKey),
  );

  const children = useMemo(() => epic.data?.children ?? [], [epic.data]);
  const progress = epic.data?.progress;
  const issue = details?.issue;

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

  const tabs: PanelTab<EpicTab>[] = [
    {
      value: 'issues',
      label: 'Issues',
      count: children.length,
    },
    { value: 'board', label: 'Board' },
  ];

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  // Never fetched: what the issues add up to isn't known yet. While a fetch
  // runs, the loading drawing; offline or not connected, the same, saying
  // when they'll load; a failed fetch says why, as the issue page does.
  const never = epic.syncedAt === null && children.length === 0;
  // One loading screen until both its own row and its issues are in.
  const unknown = never || !details;
  const loading = epicIssuesLoading(epic) || (!details && !error);
  let body: ReactNode;
  if (!details && error) {
    body = (
      <MessagePresenter
        title={`Couldn’t load ${issueKey}`}
        detail={error}
        tone="error"
      />
    );
  } else if (loading) {
    body = <EmptyPanelPresenter kind="epic-loading" />;
  } else if (never && epic.error) {
    body = (
      <MessagePresenter
        title="Couldn’t load the epic’s issues"
        detail={epic.error}
        tone="error"
      />
    );
  } else if (never) {
    body = <EmptyPanelPresenter kind="epic-offline" />;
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
          title={name}
          tone={epicTone(issueKey)}
          summary={leadParagraph(details?.description ?? '')}
          linkFor={linkFor}
        />
      }
      labels={
        <IssueLabelsPresenter
          status={issue && statusView(issue.status)}
          assignee={details?.assignee}
          assigneeRole="Lead"
          target={
            details?.dueDate
              ? formatDayTitle(dayStart(details.dueDate), now, {
                  otherYear: true,
                })
              : undefined
          }
          fixVersions={details?.fixVersions}
          size={size}
          pending={
            !details ? [0.08, 0.05, 0.08] : never ? [0.05, 0.08] : undefined
          }
        />
      }
      progress={
        unknown ? (
          <EpicProgressPresenter
            pending
            label="Progress not known yet"
            percent=""
            segments={[]}
            legend={[]}
          />
        ) : (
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
      // The board, and a centred note, fill the scroll box.
      fit={tab === 'board' || unknown ? 'fill' : 'flow'}
    />
  );
}
