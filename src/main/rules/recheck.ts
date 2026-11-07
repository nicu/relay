import type { TopicSyncStatus } from '../../shared/data/sync';
import { topics, type Topic } from '../../shared/data/topics';

/** How long worklog changes gather before one recheck. */
export const RECHECK_AFTER = 200;

interface RecheckDeps {
  sync: {
    onChanged(listener: (topics: Topic[]) => void): unknown;
    status(): TopicSyncStatus[];
    settled(topic: Topic): Promise<void>;
  };
  /** Re-checks state and day rules; true when what holds moved. */
  recheck(): boolean;
  /** Announces Inbox when it did. */
  announce(): void;
  /** "Run rules after sync": an inbox sync's own run decides what holds. */
  runsAfterSync(): boolean;
  /** `setTimeout` (a test passes its own). */
  later?: (work: () => void, ms: number) => unknown;
}

/**
 * Time logged in the app or brought by a worklogs sync re-checks state and
 * day rules (docs/rules.md › Model), once for a burst of weeks rather than
 * once per week: each check reads every stored event and involved issue.
 * During an inbox sync it waits, and is skipped when that sync's own rules
 * run (with "Run rules after sync") decided what holds from the same data.
 */
export function registerWorklogRecheck({
  sync,
  recheck,
  announce,
  runsAfterSync,
  later = (work, ms) => setTimeout(work, ms),
}: RecheckDeps) {
  const inboxTopic = topics.inbox();
  let waiting = false;
  const inboxSyncing = () =>
    sync.status().some((s) => s.topic === inboxTopic && s.state === 'syncing');
  const check = () => {
    if (recheck()) announce();
  };
  const fire = () => {
    waiting = false;
    if (!inboxSyncing()) {
      check();
      return;
    }
    void sync.settled(inboxTopic).then(() => {
      const after = sync.status().find((s) => s.topic === inboxTopic);
      // It ran its rules over what's stored now; else (failed, offline,
      // rules off after sync) check here.
      if (after?.state === 'idle' && runsAfterSync()) return;
      check();
    });
  };
  sync.onChanged((changed) => {
    if (!changed.some((t) => t.startsWith('worklogs:'))) return;
    if (waiting) return;
    waiting = true;
    later(fire, RECHECK_AFTER);
  });
}
