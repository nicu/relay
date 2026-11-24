import { isDraftIssueKey } from '../../shared/new-issue';
import { isRunning, type TimerOrigin } from '../../shared/timers';
import type { DraftActions } from '../view-models/draftActions';
import { DECIDE, LEAVE } from '../lib/headerPriority';
import type {
  DetailHeaderLeave,
  DetailHeaderTool,
} from '../view-models/inboxDetailHeader';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * An issue's buttons in a side panel's header (and its preview's): a draft's Publish and
 * Discard, the timer (Start / Stop, staying longest as the header narrows),
 * Log time, Attach file and Copy link,
 * then the way out (Open in tab, Open in browser).
 */
export function useIssueTools(
  issueKey: string,
  /** Where the buttons are, kept with the timer they start. */
  from: TimerOrigin = 'side-panel',
): { tools: DetailHeaderTool[]; draft?: DraftActions } & DetailHeaderLeave {
  const { shortcutFor } = usePlatform();
  const timer = useTimerToggle(issueKey, from);
  return {
    draft: draftActions(issueKey),
    tools: [
      {
        priority: DECIDE,
        icon: timer.running ? 'stop' : 'play',
        label: timer.running ? 'Stop timer' : 'Start timer',
        pressed: timer.running,
        disabled: !issueKey,
        onClick: timer.onToggle,
      },
      {
        icon: 'clock',
        label: 'Log time',
        shortcut: shortcutFor('worklogs.log'),
        onClick: () => void runCommand('worklogs.log', { key: issueKey }),
      },
      {
        icon: 'paperclip',
        label: 'Attach file',
        shortcut: shortcutFor('issues.attachFile'),
        onClick: () => void runCommand('issues.attachFile', { key: issueKey }),
      },
      {
        // With the way out: the first to fold.
        priority: LEAVE,
        icon: 'link',
        label: 'Copy link',
        shortcut: shortcutFor('issues.copyLink'),
        onClick: () => void runCommand('issues.copyLink', { key: issueKey }),
      },
    ],
    onOpenInTab: () => void runCommand('issues.openInTab', { key: issueKey }),
    openInTabShortcut: shortcutFor('issues.openInTab'),
    onOpenInJira: () =>
      void runCommand('issues.openInBrowser', { key: issueKey }),
    openInJiraShortcut: shortcutFor('issues.openInBrowser'),
  };
}

/** A draft's Publish and Discard, the same in every header; none for an issue in Jira. */
export function draftActions(key: string): DraftActions | undefined {
  if (!isDraftIssueKey(key)) return undefined;
  return {
    onPublish: () => void runCommand('issues.publishDraftAndOpen', { key }),
    onDiscard: () => void runCommand('issues.discardDraft', { key }),
  };
}

/**
 * An issue's timer as its buttons draw it (docs/plans/playbooks.md ›
 * Timers): whether one runs on it, and Start or Stop; `from`: where the
 * button is, kept with the timer it starts.
 */
export function useTimerToggle(issueKey: string, from: TimerOrigin) {
  const running = useStore('timers').entries.some(
    (entry) => entry.issueKey === issueKey && isRunning(entry),
  );
  return {
    running,
    onToggle: () =>
      void (running
        ? runCommand('timers.stop', { key: issueKey })
        : runCommand('timers.start', { key: issueKey, from })),
  };
}
