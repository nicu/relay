import { isDraftIssueKey } from '../../shared/new-issue';
import { isRunning, type TimerOrigin } from '../../shared/timers';
import type { DraftActions } from '../view-models/draftActions';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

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
