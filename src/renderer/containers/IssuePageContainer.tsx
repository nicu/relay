import { epicTone } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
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
  const pinned = view.tabs.some((tab) => tab.key === issueKey && tab.pinned);

  const header = (
    <IssuePageHeaderPresenter
      issueKey={issueKey}
      epic={
        issue?.epic && {
          name: issue.epic.summary || issue.epic.key,
          tone: epicTone(issue.epic.key),
          onOpen: () =>
            void runCommand('nav.open', { page: `epic:${issue.epic?.key}` }),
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
            label: 'Copy key',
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

  if (details.status === 'ready' && !details.data) {
    return (
      <>
        {header}
        <MessagePresenter
          title="Not stored locally"
          detail={`${issueKey} isn’t in your synced issues. Open it from ⌘P to look it up in Jira.`}
        />
      </>
    );
  }

  return (
    <IssuePanelContainer
      view="my-work"
      page
      issueKey={issueKey}
      header={header}
    />
  );
}
