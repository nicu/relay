import { assistantSetUp } from '../../shared/assistant';
import type { InboxIssue } from '../../shared/data/inbox';
import { issueKeyProject } from '../../shared/issue-key';
import { shownKey } from '../../shared/new-issue';
import { issueTabs } from '../../shared/tabs';
import type { TimerOrigin } from '../../shared/timers';
import {
  epicTone,
  epicView,
  issueTypeKind,
  statusKind,
} from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import type { IssueHeaderView, IssueSize } from '../view-models/issueHeader';
import { pinTool } from '../view-models/issuePanel';
import { runCommand } from './useCommands';
import { useIssueLabels } from './useIssueLabels';
import { useIssueLinks } from './useIssueLinks';
import { draftActions, useTimerToggle } from './useIssueActions';
import { usePanelToggle } from './usePanelToggle';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';
import { useTabsView } from './useTabs';

/**
 * An issue's header at either size (docs/ui-structure.md › One issue view):
 * its key (on its page the trail before it, the status and assignee chips
 * after), then Pin, the timer, Log time, Attach, Copy link, the
 * way out (Open in tab beside a list, the rail's toggle on its page), Open
 * in browser and Ask. Its own page adds the trail before the key.
 */
export function useIssueHeader(
  issueKey: string,
  {
    size,
    known,
    from = size === 'full' ? 'issue-header' : 'side-panel',
  }: {
    size: IssueSize;
    /** What's known before the details load (Inbox's item's issue). */
    known?: InboxIssue;
    /** Where the timer button is, kept with the timer it starts. */
    from?: TimerOrigin;
  },
): IssueHeaderView {
  const details = useIssueDetails(issueKey).data;
  const issue = details?.issue ?? known;
  const labels = useIssueLabels(issueKey, issue, details);
  const { shortcutFor } = usePlatform();
  const linkFor = useIssueLinks();
  const timer = useTimerToggle(issueKey, from);
  const panelToggle = usePanelToggle();
  const assistantOn = assistantSetUp(useStore('app.preferences').assistant);
  const pinned = issueTabs(useTabsView()).some(
    (tab) => tab.key === issueKey && tab.pinned,
  );
  const full = size === 'full';
  const isEpic = issueTypeKind(issue?.type) === 'epic';
  const epic = issue?.epic;
  const project = details?.issue.projectKey ?? issueKeyProject(issueKey);
  const parent = details?.issue.parent;
  const run = (command: Parameters<typeof shortcutFor>[0], go: () => void) => ({
    shortcut: shortcutFor(command),
    onClick: go,
  });
  return {
    size,
    issueKey,
    keyLabel: shownKey(issueKey),
    ...(issue?.status ? { status: statusKind(issue.status) } : {}),
    type: {
      kind: issueTypeKind(issue?.type),
      name: issue?.type ?? 'Issue',
      tone: isEpic ? epicTone(issueKey) : undefined,
    },
    name: full && isEpic ? issue?.summary : undefined,
    link: linkFor(issueKey),
    ...(full && {
      project: {
        key: project,
        // Jira sends /browse/<project key> to the project's page.
        onOpen: () => {
          const url = linkFor(project).href;
          if (url) void runCommand('app.openExternal', { url });
        },
      },
      epic: epic && {
        key: epic.key,
        ...epicView(epic),
        link: linkFor(epic.key),
      },
      parent: parent && { key: parent.key, link: linkFor(parent.key) },
    }),
    // Its page has room for them; beside a list they're the chips' row.
    // An epic's page heads itself with them (its top), so not twice.
    labels: full && !isEpic ? labels : undefined,
    draft: draftActions(issueKey),
    pin: {
      pinned,
      look: pinTool(pinned),
      // The issue, as the star shows it: any tab on it pinned is pinned.
      ...run(
        'tabs.togglePin',
        () =>
          void runCommand('tabs.setPinned', { key: issueKey, pinned: !pinned }),
      ),
    },
    timer: isEpic ? undefined : timer,
    logTime: isEpic
      ? undefined
      : run(
          'worklogs.log',
          () => void runCommand('worklogs.log', { key: issueKey }),
        ),
    attach: run(
      'issues.attachFile',
      () => void runCommand('issues.attachFile', { key: issueKey }),
    ),
    copyLink: run(
      'issues.copyLink',
      () => void runCommand('issues.copyLink', { key: issueKey }),
    ),
    openInTab: full
      ? undefined
      : run(
          'issues.openInTab',
          () => void runCommand('issues.openInTab', { key: issueKey }),
        ),
    openInBrowser: run(
      'issues.openInBrowser',
      () => void runCommand('issues.openInBrowser', { key: issueKey }),
    ),
    // ⌘J opens the window's chat on what's shown: this issue.
    ask: assistantOn
      ? run(
          'assistant.open',
          () => void runCommand('assistant.open', { subject: issueKey }),
        )
      : undefined,
    panelToggle: full ? panelToggle : undefined,
  };
}
