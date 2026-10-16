import type { DetailHeaderTool } from '../presenters/InboxDetailHeaderPresenter';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/**
 * An issue's actions in a side panel's header, those that work today: log
 * time, open in a tab, copy link, then open in Jira after a divider.
 */
export function useIssueTools(issueKey: string) {
  const { shortcutFor } = usePlatform();
  const tools: DetailHeaderTool[] = [
    {
      icon: 'clock',
      label: 'Log time',
      shortcut: shortcutFor('worklog.log'),
      onClick: () => void runCommand('worklog.log', { key: issueKey }),
    },
    {
      icon: 'arrow-up-right',
      label: 'Open in tab',
      shortcut: shortcutFor('issue.openInTab'),
      onClick: () => void runCommand('issue.openInTab', { key: issueKey }),
    },
    {
      icon: 'link',
      label: 'Copy link',
      shortcut: shortcutFor('issue.copyLink'),
      onClick: () => void runCommand('issue.copyLink', { key: issueKey }),
    },
  ];
  return {
    tools,
    onOpenInJira: () =>
      void runCommand('issue.openInBrowser', { key: issueKey }),
    openInJiraShortcut: shortcutFor('issue.openInBrowser'),
  };
}
