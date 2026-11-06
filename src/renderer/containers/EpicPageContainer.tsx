import type { ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { epicDay, epicSize } from '../../shared/epic-page';
import { leadParagraph } from '../../shared/markdown';
import { epicTone, statusView } from '../../shared/workflow';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { runCommand } from '../hooks/useCommands';
import { useEpicIssues } from '../hooks/useEpicIssues';
import { useEpicSelection } from '../hooks/useEpicSelection';
import { useEpicViewMode } from '../hooks/useEpicViewMode';
import { useIssueCalendar } from '../hooks/useIssueCalendar';
import { CALENDAR_LAYOUT_SHOWN } from '../../shared/issue-calendar';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useTimelineZoomControls } from '../hooks/useTimelineViewport';
import { usePlatform } from '../hooks/usePlatform';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { IssueUnavailablePresenter } from '../presenters/IssueUnavailablePresenter';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import { Loader } from '../primitives';
import { epicProgressView, VIEW_MODE_COMMANDS } from '../view-models/epicPage';
import { issueLabelsView } from '../view-models/issuePanel';
import { EpicIssuesContainer } from './EpicIssuesContainer';
import { IssueFilterBarContainer } from './IssueFilterBarContainer';
import { KeyHintsContainer } from './KeyHintsContainer';

/**
 * An epic's own page, in its tab: the breadcrumb, title, summary, labels and
 * progress over its issues (all of them, from Jira) as a grouped list, a
 * board, a timeline (burn-up and Gantt) or a calendar, switched, ordered and displayed from the header as My work's are
 * (display options of the view `epic`, shared by every epic). Its Releases,
 * Details, Development and Links are the right panel (`IssueRailContainer`).
 */
export function EpicPageContainer({
  issueKey,
  details,
  header,
}: {
  issueKey: string;
  details: IssueDetails;
  /** The issue page's header; given New issue. */
  header: (controls?: IssueViewControls) => ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const zoom = useTimelineZoomControls();
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const mode = useEpicViewMode();
  const { issue } = details;
  const issues = useEpicIssues({
    issueKey,
    projectKey: issue.projectKey,
    children: epic.data?.children,
    mode,
    now,
  });
  const selection = useEpicSelection(issue, issueKey, issues.children);
  const { all, view, filters, people } = issues;
  const progress = epic.data?.progress;
  // Its Calendar: the issues the filters let through, by due date.
  const calendar = useIssueCalendar({
    enabled: mode === 'calendar',
    display: view.display,
    setDisplay: view.setDisplay,
    issues: issues.theirs,
    groups: issues.groups,
    listHints: selection.hints,
    now,
  });

  // Its issues never fetched: the issue page's loader carries on while they
  // come (one loader, `issue:KEY`); else why they aren't here, in its place.
  const never = epic.syncedAt === null && all.length === 0;
  const phase = useLoaderVisible(epicIssuesLoading(epic), `issue:${issueKey}`);
  if (phase !== 'content') {
    return (
      <>
        {header()}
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
        {header()}
        <IssueUnavailablePresenter issueKey={issueKey} error={epic.error} />
      </>
    );
  }

  return (
    <EpicPageLayout
      header={header({
        onNewIssue: () =>
          void runCommand('issue.create', { epicKey: issueKey }),
        newIssueShortcut: shortcutFor('issue.create'),
      })}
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
          view={issueLabelsView({
            status: statusView(issue.status),
            assignee: details.assignee,
            assigneeRole: 'Lead',
            target: details.dueDate ? epicDay(details.dueDate, now) : undefined,
            fixVersions: details.fixVersions,
            size: epic.data ? epicSize(all, progress) : undefined,
          })}
        />
      }
      progress={
        progress &&
        progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        )
      }
      toolbar={
        <IssueFilterBarContainer
          issues={all}
          filters={filters.filters}
          onToggle={filters.toggle}
          onClearField={(field) => filters.set(field, [])}
          onClearAll={filters.clear}
          people={{
            people: issues.everyone,
            chosen: people.chosen,
            onToggle: people.toggle,
            onClear: people.clear,
          }}
          total={all.length}
          shown={issues.theirs.length}
          controls={{
            zoom: mode === 'timeline' ? zoom : undefined,
            calendar: mode === 'calendar' ? calendar.controls : undefined,
            display: {
              open: view.menuOpen,
              buttonRef: view.menuButtonRef,
              onToggle: view.toggleMenu,
            },
            layout: {
              mode,
              timeline: true,
              calendar: CALENDAR_LAYOUT_SHOWN,
              onChange: (next) =>
                void runCommand(VIEW_MODE_COMMANDS[next], undefined),
            },
          }}
        />
      }
      body={
        <EpicIssuesContainer
          issues={issues}
          selection={selection}
          mode={mode}
          calendar={calendar}
          details={details}
          progress={progress}
          error={epic.error}
          now={now}
          linkFor={linkFor}
        />
      }
      keys={
        all.length > 0 && (
          <KeyHintsContainer
            hints={calendar.grid ? calendar.hints : selection.hints}
          />
        )
      }
      fit={mode === 'board' || calendar.grid ? 'fill' : 'flow'}
      onBodyMouseDown={selection.onRegionMouseDown}
    />
  );
}
