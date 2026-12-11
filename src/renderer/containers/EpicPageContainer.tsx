import { useStatusActions } from '../hooks/useStatusActions';
import { useMemo, type ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { epicDay, epicSize } from '../../shared/epic-page';
import { EPIC_GROUPINGS } from '../../shared/issue-display';
import { leadParagraph } from '../../shared/markdown';
import { EPIC_EMPTY } from '../../shared/pages';
import { issuesPaletteSelection, paletteIssue } from '../../shared/palette';
import { epicTone, statusView } from '../../shared/workflow';
import {
  epicIssuesLoading,
  useEpicChildren,
  useEpicPage,
} from '../data/useEpicPage';
import { runCommand, useCommandOffered } from '../hooks/useCommands';
import { epicCursorView } from '../hooks/useIssueCursor';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { PageHeadPresenter } from '../presenters/PageHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { issueUnavailable, issueLabelsView } from '../view-models/issuePanel';
import type { IssueViewControls } from '../view-models/issuesView';
import { Loader } from '../primitives';
import { epicProgressView } from '../view-models/epicPage';
import { EpicTimelineContainer } from './EpicTimelineContainer';
import { IssuesViewContainer } from './IssuesPageContainer';

/**
 * An epic's own page, in its tab: the breadcrumb, title, summary, labels and
 * progress over its issues (all of them, from Jira), as a project's and a
 * release's page: an issue view under a head (`IssuesViewContainer`), its
 * Timeline the burn-up over the Gantt. Its view options, layout, folds and
 * filters are this epic's (`epic:KEY`). Its filter bar's Release pill is
 * always there; the right side is for a peek.
 */
/** Its Release pill, always: one release's issues of the epic. */
const RELEASE_PINNED = ['release'] as const;

export function EpicPageContainer({
  issueKey,
  details,
  header,
}: {
  issueKey: string;
  details: IssueDetails;
  /** The issue page's header; given New issue and the view's controls. */
  header: (controls?: IssueViewControls) => ReactNode;
}) {
  // A release opens from here only while Releases is on.
  const releasesOn = useCommandOffered('releases.open');
  const epic = useEpicPage(issueKey);
  const read = useEpicChildren(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const { issue } = details;
  // The epic is the page's issue: ⌘K offers its plugins' status commands.
  const statusActions = useStatusActions(
    { key: issueKey, status: issue.status },
    { palette: true },
  );
  const progress = epic.data?.progress;
  const viewId = epicCursorView(issueKey);
  const newIssue = useMemo(() => ({ epicKey: issueKey }), [issueKey]);
  // ⌘K's commands apply to the selected issues, else to the epic itself.
  const pagePalette = issuesPaletteSelection(
    [paletteIssue({ ...issue, key: issueKey })],
    { page: true },
  );
  const dayNotes = useMemo(
    () =>
      details.dueDate
        ? { [details.dueDate]: 'Epic target' }
        : ({} as Record<string, string>),
    [details.dueDate],
  );

  // Its issues never fetched: the issue page's loader carries on while they
  // come (one loader, `issue:KEY`); else why they aren't here, in its place.
  const all = read.data ?? [];
  const never = epic.syncedAt === null && all.length === 0;
  const phase = useLoaderVisible(epicIssuesLoading(epic), `issue:${issueKey}`);
  if (phase !== 'content') {
    return (
      <>
        {header()}
        {phase === 'loader' && (
          <Loader
            size="page"
            label="Loading issue…"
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
        <MessagePresenter {...issueUnavailable(issueKey, epic.error)} />
      </>
    );
  }

  return (
    <IssuesViewContainer
      viewId={viewId}
      title={issue.summary || issueKey}
      read={read}
      ownDrafts
      withPeople
      without={['epic']}
      groupings={EPIC_GROUPINGS}
      projectKey={issue.projectKey}
      storageKey={`relay.${viewId}`}
      loading="Loading the epic’s issues…"
      empty={EPIC_EMPTY}
      header={header}
      newIssue={newIssue}
      pagePalette={pagePalette}
      dayNotes={dayNotes}
      burnupLine
      pinnedFilters={RELEASE_PINNED}
      head={{
        head: (
          <PageHeadPresenter
            title={issue.summary || issueKey}
            tone={epicTone(issueKey)}
            summary={leadParagraph(details.description ?? '')}
            linkFor={linkFor}
          />
        ),
        labels: (
          <IssueLabelsPresenter
            view={issueLabelsView({
              status: statusView(issue.status),
              statusActions,
              assignee: details.assignee,
              assigneeRole: 'Lead',
              target: details.dueDate
                ? epicDay(details.dueDate, now)
                : undefined,
              fixVersions: details.fixVersions,
              size: epic.data ? epicSize(all, progress) : undefined,
              // Its status and lead change as an issue's do, from its chips.
              onStatus: () =>
                void runCommand('issues.changeStatus', { key: issueKey }),
              onAssignee: () =>
                void runCommand('issues.changeAssignee', { key: issueKey }),
              onFixVersion: releasesOn
                ? (name) => void runCommand('releases.open', { name })
                : undefined,
            })}
          />
        ),
        progress: progress && progress.total > 0 && (
          <EpicProgressPresenter {...epicProgressView(progress)} />
        ),
      }}
      timeline={(list, shown, rows) => (
        <EpicTimelineContainer
          epicKey={issueKey}
          lineStatus={shown.lineStatus}
          shown={rows.issues}
          dueDate={details.dueDate}
          people={shown.people}
          now={now}
          linkFor={linkFor}
          list={{ ...list, groups: rows.groups }}
        />
      )}
    />
  );
}
