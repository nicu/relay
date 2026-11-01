import type { ActivitySignal } from '../../shared/activity';
import { runCommand } from './useCommands';

/**
 * Opens a signal: a commit on its remote; a Jira change in the side panel
 * at it, a worklog on its issue's Worklogs tab.
 */
export function openActivitySignal(signal: ActivitySignal) {
  const { commit, issueKey } = signal;
  if (commit)
    void runCommand('activity.openCommit', {
      repo: commit.repo,
      sha: commit.sha,
    });
  else if (issueKey)
    void runCommand('panel.showEvent', {
      key: issueKey,
      at: signal.at,
      ...(signal.kind === 'worklog'
        ? { tab: 'worklogs' as const }
        : { id: signal.id }),
    });
}
