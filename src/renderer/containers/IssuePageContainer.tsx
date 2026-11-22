import { topics } from '../../shared/data/topics';
import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import { useEffect, useState } from 'react';
import { epicTone, epicView, issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useSyncStatus } from '../data/useSyncStatus';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { draftActions, useTimerToggle } from '../hooks/useIssueTools';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePlatform } from '../hooks/usePlatform';
import { useTabsView } from '../hooks/useTabs';
import { issueTabs } from '../../shared/tabs';
import { IssuePageHeaderPresenter } from '../presenters/IssuePageHeaderPresenter';
import { IssueUnavailablePresenter } from '../presenters/IssueUnavailablePresenter';
import { Loader } from '../primitives';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import { EpicPageContainer } from './EpicPageContainer';
import { IssuePanelContainer } from './IssuePanelContainer';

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
  const project = issue?.projectKey ?? issueKey.split('-')[0];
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

  // Not stored and nothing fetching it: looked up, which the cache answers
  // (not found or failed too) inside Sync every (docs/data-layer.md).
  const missing =
    details.status === 'ready' && !details.data && !details.refreshing;
  // `retry`: the read failed (offline, a network error), not Jira saying
  // no; it runs again after Inbox's next sync reaches Jira (once a sync,
  // not once for each of its topics).
  const [lookup, setLookup] = useState<
    | { state: 'running' }
    | { state: 'failed'; error: string; retry: boolean }
    | null
  >(null);
  const { lastSyncedAt } = useSyncStatus(topics.inbox());
  useEffect(() => {
    setLookup((last) => (last?.state === 'failed' && last.retry ? null : last));
  }, [lastSyncedAt]);
  useEffect(() => {
    if (!missing || lookup) return;
    // Made here and gone (a draft discarded, a new issue dropped): Jira
    // never had it, so there's nothing to ask.
    if (isLocalIssueKey(issueKey)) {
      setLookup({
        state: 'failed',
        error: isDraftIssueKey(issueKey)
          ? 'This draft was discarded. Undo (⌘Z) brings it back.'
          : 'This new issue was discarded before Jira had it.',
        retry: false,
      });
      return;
    }
    setLookup({ state: 'running' });
    runCommand('issue.refresh', { key: issueKey, ifStale: true }).then(
      (found) =>
        // Found: the stored issue shows as soon as the read catches up.
        setLookup(
          found
            ? { state: 'running' }
            : {
                state: 'failed',
                error:
                  'Jira didn’t return it: it may have moved, or you can’t see it.',
                retry: false,
              },
        ),
      (error: unknown) =>
        setLookup({
          state: 'failed',
          error: error instanceof Error ? error.message : String(error),
          retry: true,
        }),
    );
  }, [missing, lookup, issueKey]);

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
      onLogTime={
        isEpic
          ? undefined
          : () => void runCommand('worklog.log', { key: issueKey })
      }
      onAttach={() => void runCommand('issue.attachFile', { key: issueKey })}
      shortcuts={{
        pin: shortcutFor('tabs.togglePin'),
        logTime: shortcutFor('worklog.log'),
        attach: shortcutFor('issue.attachFile'),
        copyLink: shortcutFor('issue.copyLink'),
        openInJira: shortcutFor('issue.openInBrowser'),
      }}
      // The issue, as the star shows it: any tab on it pinned is pinned.
      onTogglePin={() =>
        void runCommand('tabs.setPinned', { key: issueKey, pinned: !pinned })
      }
      onCopyLink={() => void runCommand('issue.copyLink', { key: issueKey })}
      onOpenInJira={() =>
        void runCommand('issue.openInBrowser', { key: issueKey })
      }
      draft={draftActions(issueKey)}
    />
  );

  // Not stored yet: it's fetched from Jira and kept (an open tab's issue is
  // always stored), under the page loader, whatever its type; an epic's page
  // carries the same loader on until its issues are in. Only a failed fetch
  // says so, with Jira's reason.
  const failed = lookup?.state === 'failed' ? lookup.error : details.error;
  const phase = useLoaderVisible(!details.data && !failed, `issue:${issueKey}`);
  if (!details.data && failed) {
    return (
      <>
        {headerFor()}
        <IssueUnavailablePresenter issueKey={issueKey} error={failed} />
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
            label="Loading issue"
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
