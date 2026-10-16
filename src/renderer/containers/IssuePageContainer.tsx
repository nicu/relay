import { useEffect, useState } from 'react';
import { epicTone, epicView, issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useSyncStatus } from '../data/useSyncStatus';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useTabs } from '../hooks/useTabs';
import {
  IssuePageHeaderPresenter,
  type IssuePageHeaderView,
} from '../presenters/IssuePageHeaderPresenter';
import { IssueUnavailablePresenter } from '../presenters/IssueUnavailablePresenter';
import { Loader } from '../primitives';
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
  const { view, tabEntries } = useTabs();
  const { shortcutFor, acceleratorFor } = usePlatform();
  // In the preview slot ("Open issues in preview"): no tab yet.
  const preview = useStore('issues.preview') === issueKey;
  const openInTab = () => void runCommand('issue.openInTab', { key: issueKey });
  const more = useMenuButton();
  const issue = details.data?.issue;
  const epic = issue?.epic;
  const project = issue?.projectKey ?? issueKey.split('-')[0];
  const linkFor = useIssueLinks();
  const pinned = view.tabs.some((tab) => tab.key === issueKey && tab.pinned);
  const isEpic = issueTypeKind(issue?.type) === 'epic';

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

  // An epic's page adds its issues' view controls.
  const headerFor = (view?: IssuePageHeaderView) => (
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
      shortcuts={{
        pin: shortcutFor('tabs.togglePin'),
        logTime: shortcutFor('worklog.log'),
        copyLink: shortcutFor('issue.copyLink'),
        openInTab: shortcutFor('issue.openInTab'),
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
          ...(preview
            ? [
                {
                  label: 'Open in tab',
                  accelerator: acceleratorFor('issue.openInTab'),
                  run: openInTab,
                },
              ]
            : []),
          {
            label: `Copy ${issueKey}`,
            run: () => void runCommand('issue.copyKey', { key: issueKey }),
          },
          ...tabEntries(issueKey).slice(1),
        ])
      }
      onOpenInTab={preview ? openInTab : undefined}
      onOpenInJira={() =>
        void runCommand('issue.openInBrowser', { key: issueKey })
      }
      view={view}
    />
  );
  const header = headerFor();

  // Not stored yet: it's fetched from Jira and kept (an open tab's issue is
  // always stored), under the page loader, whatever its type; an epic's page
  // carries the same loader on until its issues are in. Only a failed fetch
  // says so, with Jira's reason.
  const failed = lookup?.state === 'failed' ? lookup.error : details.error;
  const phase = useLoaderVisible(!details.data && !failed, `issue:${issueKey}`);
  if (!details.data && failed) {
    return (
      <>
        {header}
        <IssueUnavailablePresenter issueKey={issueKey} error={failed} />
      </>
    );
  }
  if (!details.data || phase !== 'content') {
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
      header={header}
    />
  );
}
