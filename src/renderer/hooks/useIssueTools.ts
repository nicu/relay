import { isDraftIssueKey } from '../../shared/new-issue';
import type { DraftActions } from '../presenters/DraftActionsPresenter';
import {
  LEAVE,
  type DetailHeaderLeave,
  type DetailHeaderTool,
} from '../presenters/InboxDetailHeaderPresenter';
import { useDefaultAgent } from './useAgentCommands';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/**
 * An issue's buttons in a side panel's header: a draft's Publish and
 * Discard, Log time, Attach file, Open in the default AI app and Copy link,
 * then the way out (Open in tab, Open in browser).
 */
export function useIssueTools(
  issueKey: string,
): { tools: DetailHeaderTool[]; draft?: DraftActions } & DetailHeaderLeave {
  const { shortcutFor } = usePlatform();
  const agent = useDefaultAgent();
  return {
    draft: draftActions(issueKey),
    tools: [
      {
        icon: 'clock',
        label: 'Log time',
        shortcut: shortcutFor('worklog.log'),
        onClick: () => void runCommand('worklog.log', { key: issueKey }),
      },
      {
        icon: 'paperclip',
        label: 'Attach file',
        shortcut: shortcutFor('issue.attachFile'),
        onClick: () => void runCommand('issue.attachFile', { key: issueKey }),
      },
      {
        icon: agent.icon,
        label: `Open in ${agent.label}`,
        shortcut: shortcutFor('issue.openInAgent'),
        onClick: () => void runCommand('issue.openInAgent', { key: issueKey }),
      },
      {
        // With the way out: the first to fold.
        priority: LEAVE,
        icon: 'link',
        label: 'Copy link',
        shortcut: shortcutFor('issue.copyLink'),
        onClick: () => void runCommand('issue.copyLink', { key: issueKey }),
      },
    ],
    onOpenInTab: () => void runCommand('issue.openInTab', { key: issueKey }),
    openInTabShortcut: shortcutFor('issue.openInTab'),
    onOpenInJira: () =>
      void runCommand('issue.openInBrowser', { key: issueKey }),
    openInJiraShortcut: shortcutFor('issue.openInBrowser'),
  };
}

/** A draft's Publish and Discard, the same in every header; none for an issue in Jira. */
export function draftActions(key: string): DraftActions | undefined {
  if (!isDraftIssueKey(key)) return undefined;
  return {
    onPublish: () => void runCommand('issue.publishDraftAndOpen', { key }),
    onDiscard: () => void runCommand('issue.discardDraft', { key }),
  };
}
