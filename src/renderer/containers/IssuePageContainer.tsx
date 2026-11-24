import { epicTone, epicView, issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueLookup } from '../hooks/useIssueLookup';
import { draftActions, useTimerToggle } from '../hooks/useIssueTools';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePlatform } from '../hooks/usePlatform';
import { useTabsView } from '../hooks/useTabs';
import { issueTabs } from '../../shared/tabs';
import { shownKey } from '../../shared/new-issue';
import { IssuePageHeaderPresenter } from '../presenters/IssuePageHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { issueUnavailable, pinTool } from '../view-models/issuePanel';
import { Loader } from '../primitives';
import type { IssueViewControls } from '../view-models/issuesView';
import { EpicPageContainer } from './EpicPageContainer';
import { IssuePanelContainer } from './IssuePanelContainer';
import { issueKeyProject } from '../../shared/issue-key';

/**
 * An issue's own page, shown in its tab: the breadcrumb and actions, then
 * the title, fields, description and thread in a wide column. Its Details,
 * Development, Links and Related are the right panel (`IssueRailContainer`).
 * An epic's is the epic page (`EpicPageContainer`).
 */
export function IssuePageContainer({ issueKey }: { issueKey: string }) {
  return <IssuePage key={issueKey} issueKey={issueKey} />;
}

function IssuePage({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const view = useTabsView();
  const { shortcutFor } = usePlatform();
  const issue = details.data?.issue;
  const epic = issue?.epic;
  const project = issue?.projectKey ?? issueKeyProject(issueKey);
  const linkFor = useIssueLinks();
  const pinned = issueTabs(view).some(
    (tab) => tab.key === issueKey && tab.pinned,
  );
  const isEpic = issueTypeKind(issue?.type) === 'epic';

  // The command palette offers issue commands for this issue (an epic's
  // page publishes its own: the epic, or its selected issues).
  usePaletteContext(
    issue && !isEpic
      ? {
          kinds: ['issue'],
          count: 1,
          key: issueKey,
          type: issue.type,
          title: issue.summary,
          issueKeys: [issueKey],
          page: true,
        }
      : null,
  );

  // Not stored and nothing fetching it: looked up in Jira, as every side
  // panel does; why it isn't here once that's known.
  const failed = useIssueLookup(issueKey, details);

  const panelToggle = usePanelToggle();
  const timer = useTimerToggle(issueKey, 'issue-header');
  // An epic's page adds New issue.
  const headerFor = (controls?: IssueViewControls) => (
    <IssuePageHeaderPresenter
      controls={controls}
      panelToggle={panelToggle}
      project={{
        key: project,
        onOpen: () => {
          // Jira sends /browse/<project key> to the project's page.
          const url = linkFor(project).href;
          if (url) void runCommand('app.openExternal', { url });
        },
      }}
      issueKey={issueKey}
      keyLabel={shownKey(issueKey)}
      type={{
        kind: issueTypeKind(issue?.type),
        name: issue?.type ?? 'Issue',
        tone: isEpic ? epicTone(issueKey) : undefined,
      }}
      name={isEpic ? issue?.summary : undefined}
      timer={isEpic ? undefined : timer}
      link={linkFor(issueKey)}
      parent={
        issue?.parent && {
          key: issue.parent.key,
          link: linkFor(issue.parent.key),
        }
      }
      epic={
        epic && {
          key: epic.key,
          ...epicView(epic),
          link: linkFor(epic.key),
        }
      }
      pinned={pinned}
      pin={pinTool(pinned)}
      onLogTime={
        isEpic
          ? undefined
          : () => void runCommand('worklogs.log', { key: issueKey })
      }
      onAttach={() => void runCommand('issues.attachFile', { key: issueKey })}
      shortcuts={{
        pin: shortcutFor('tabs.togglePin'),
        logTime: shortcutFor('worklogs.log'),
        attach: shortcutFor('issues.attachFile'),
        copyLink: shortcutFor('issues.copyLink'),
        openInJira: shortcutFor('issues.openInBrowser'),
      }}
      // The issue, as the star shows it: any tab on it pinned is pinned.
      onTogglePin={() =>
        void runCommand('tabs.setPinned', { key: issueKey, pinned: !pinned })
      }
      onCopyLink={() => void runCommand('issues.copyLink', { key: issueKey })}
      onOpenInJira={() =>
        void runCommand('issues.openInBrowser', { key: issueKey })
      }
      draft={draftActions(issueKey)}
    />
  );

  // Not stored yet: it's fetched from Jira and kept (an open tab's issue is
  // always stored), under the page loader, whatever its type; an epic's page
  // carries the same loader on until its issues are in. Only a failed fetch
  // says so, with Jira's reason.
  const phase = useLoaderVisible(!details.data && !failed, `issue:${issueKey}`);
  if (!details.data && failed) {
    return (
      <>
        {headerFor()}
        <MessagePresenter {...issueUnavailable(issueKey, failed)} />
      </>
    );
  }
  if (!details.data || phase !== 'content') {
    return (
      <>
        {headerFor()}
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

  if (isEpic) {
    return (
      <EpicPageContainer
        issueKey={issueKey}
        details={details.data}
        header={headerFor}
      />
    );
  }

  return (
    <IssuePanelContainer
      view="issue"
      page
      issueKey={issueKey}
      header={headerFor()}
    />
  );
}
