import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import { useEffect, useState } from 'react';
import { epicTone, epicView, issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useSyncStatus } from '../data/useSyncStatus';
import { useDefaultAgent } from '../hooks/useAgentCommands';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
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
  const { view } = useTabs();
  const { shortcutFor } = usePlatform();
  // In the preview slot ("Open issues in preview"): no tab yet.
  const preview = useStore('issues.preview') === issueKey;
  const openInTab = () => void runCommand('issue.openInTab', { key: issueKey });
  const issue = details.data?.issue;
  const epic = issue?.epic;
  const project = issue?.projectKey ?? issueKey.split('-')[0];
  const linkFor = useIssueLinks();
  const pinned = view.tabs.some((tab) => tab.key === issueKey && tab.pinned);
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

  // Not stored and nothing fetching it (its last read was moments ago):
  // ask Jira for it now, once, rather than waiting out the freshness window.
  const missing =
    details.status === 'ready' && !details.data && !details.refreshing;
  // `retry`: the read failed (offline, a network error), not Jira saying
  // no; it runs again after the next sync that reaches Jira.
  const [lookup, setLookup] = useState<
    | { state: 'running' }
    | { state: 'failed'; error: string; retry: boolean }
    | null
  >(null);
  const { lastSyncedAt } = useSyncStatus();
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
    runCommand('issue.refresh', { key: issueKey }).then(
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

  const agent = useDefaultAgent();
  // An epic's page adds New issue.
  const headerFor = (controls?: IssueViewControls) => (
    <IssuePageHeaderPresenter
      controls={controls}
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
      timer={!isEpic}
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
        openInTab: shortcutFor('issue.openInTab'),
        openInJira: shortcutFor('issue.openInBrowser'),
        openInAgent: shortcutFor('issue.openInAgent'),
      }}
      onTogglePin={() =>
        void runCommand('tabs.setPinned', { key: issueKey, pinned: !pinned })
      }
      onCopyLink={() => void runCommand('issue.copyLink', { key: issueKey })}
      openInAgent={{
        label: `Open in ${agent.label}`,
        icon: agent.icon,
        onOpen: () => void runCommand('issue.openInAgent', { key: issueKey }),
      }}
      onOpenInTab={preview ? openInTab : undefined}
      onOpenInJira={() =>
        void runCommand('issue.openInBrowser', { key: issueKey })
      }
      draft={
        isDraftIssueKey(issueKey)
          ? {
              onPublish: () =>
                void runCommand('issue.publishDraftAndOpen', { key: issueKey }),
              onDiscard: () =>
                void runCommand('issue.discardDraft', { key: issueKey }),
            }
          : undefined
      }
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
