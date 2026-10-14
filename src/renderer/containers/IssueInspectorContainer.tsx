import type { ReactNode } from 'react';
import { statusView } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { runCommand } from '../hooks/useCommands';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePlatform } from '../hooks/usePlatform';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { issueTypeView } from '../view/issueShape';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * The right panel on My work, epic pages and search: the open issue, with
 * only the actions that work today (open in a tab, copy link, open in Jira).
 * `lead` takes the header's status and key (an epic page's switch).
 */
export function IssueInspectorContainer({
  issueKey,
  lead,
}: {
  issueKey: string | null;
  lead?: ReactNode;
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return <IssueInspector key={issueKey} issueKey={issueKey} lead={lead} />;
}

function IssueInspector({
  issueKey,
  lead,
}: {
  issueKey: string;
  lead?: ReactNode;
}) {
  const details = useIssueDetails(issueKey);
  const linkFor = useIssueLinks();
  const { shortcutFor } = usePlatform();
  const issue = details.data?.issue;

  if (details.status === 'ready' && !details.data) {
    return (
      <MessagePresenter
        title="Not stored locally"
        detail={`${issueKey} isn’t in your synced issues yet.`}
      />
    );
  }

  return (
    <IssuePanelContainer
      view="issue"
      issueKey={issueKey}
      header={
        <InboxDetailHeaderPresenter
          issueKey={issueKey}
          lead={lead}
          status={issue ? statusView(issue.status) : undefined}
          type={issueTypeView(issue?.type)}
          keyLink={linkFor(issueKey)}
          tools={[
            {
              icon: 'arrow-up-right',
              label: 'Open in tab',
              shortcut: shortcutFor('issue.openInTab'),
              onClick: () => void runCommand('issue.open', { key: issueKey }),
            },
            {
              icon: 'link',
              label: 'Copy link',
              shortcut: shortcutFor('issue.copyLink'),
              onClick: () =>
                void runCommand('issue.copyLink', { key: issueKey }),
            },
          ]}
          onOpenInJira={() =>
            void runCommand('issue.openInBrowser', { key: issueKey })
          }
          openInJiraShortcut={shortcutFor('issue.openInBrowser')}
        />
      }
    />
  );
}
