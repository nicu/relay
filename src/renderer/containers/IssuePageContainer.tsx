import { useEffect, useState } from 'react';
import { epicView, issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useSyncStatus } from '../data/useSyncStatus';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePlatform } from '../hooks/usePlatform';
import { useTabs } from '../hooks/useTabs';
import { IssuePageHeaderPresenter } from '../presenters/IssuePageHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * An issue's own page, shown in its tab: the breadcrumb and actions, then
 * the title, fields, description and thread in a wide column. Its Details,
 * Development, Links and Related are the right panel (`IssueRailContainer`).
 */
export function IssuePageContainer({ issueKey }: { issueKey: string }) {
  return <IssuePage key={issueKey} issueKey={issueKey} />;
}

function IssuePage({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const { view, tabEntries } = useTabs();
  const { shortcutFor } = usePlatform();
  const more = useMenuButton();
  const issue = details.data?.issue;
  const epic = issue?.epic;
  const project = issue?.projectKey ?? issueKey.split('-')[0];
  const linkFor = useIssueLinks();
  const pinned = view.tabs.some((tab) => tab.key === issueKey && tab.pinned);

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

  const header = (
    <IssuePageHeaderPresenter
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
      }}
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
          // No link until the epic page shows something.
        }
      }
      pinned={pinned}
      shortcuts={{
        pin: shortcutFor('tabs.togglePin'),
        copyLink: shortcutFor('issue.copyLink'),
        openInJira: shortcutFor('issue.openInBrowser'),
      }}
      onTogglePin={() =>
        void runCommand('tabs.setPinned', { key: issueKey, pinned: !pinned })
      }
      onCopyLink={() => void runCommand('issue.copyLink', { key: issueKey })}
      moreOpen={more.open}
      moreRef={more.buttonRef}
      onMore={() =>
        void more.show([
          {
            label: `Copy ${issueKey}`,
            run: () => void runCommand('issue.copyKey', { key: issueKey }),
          },
          ...tabEntries(issueKey).slice(1),
        ])
      }
      onOpenInJira={() =>
        void runCommand('issue.openInBrowser', { key: issueKey })
      }
    />
  );

  // Not stored yet: it's fetched from Jira and kept (an open tab's issue is
  // always stored); only a failed fetch says so, with Jira's reason.
  const failed = lookup?.state === 'failed' ? lookup.error : details.error;
  if (!details.data && !failed) {
    return (
      <>
        {header}
        <MessagePresenter title={`Loading ${issueKey}…`} />
      </>
    );
  }
  if (!details.data) {
    return (
      <>
        {header}
        <MessagePresenter title={`Couldn’t load ${issueKey}`} detail={failed} />
      </>
    );
  }

  return (
    <IssuePanelContainer
      view="issue"
      page
      issueKey={issueKey}
      header={header}
    />
  );
}
