// Changes not in Jira yet (docs/data-layer.md › Outbox), and what failed to
// sync from Jira (docs/data-layer.md › Sync status).

import { z } from 'zod';
import { command, noInput, typed } from '../../operations';
import type { Topic } from '../../data/topics';

/** An outbox entry's id. */
const id = z.number();
/**
 * Not checked here: a name the sync doesn't know reads nothing, as before
 * (`sync.refresh` drops what isn't a topic itself).
 */
const topic = typed<Topic>();

export const OUTBOX_COMMANDS = {
  /**
   * Sends what waits for Jira now, backed-off changes too; refused and
   * conflicting ones stay as they are (Wait Until Sent).
   */
  'outbox.sendNow': command({
    host: 'main',
    title: 'Send waiting changes now',
    input: noInput,
  }),
  /** Sends a change Jira refused (or one waiting) again now. */
  'outbox.retry': command({
    host: 'main',
    title: 'Retry',
    input: z.object({ id }),
  }),
  /** Sends every change not in Jira yet now, and resumes pushing. */
  'outbox.retryAll': command({
    host: 'main',
    title: 'Send changes to Jira now',
    palette: { section: 'app', keywords: 'outbox retry push sync pending' },
    input: noInput,
  }),
  /** A change in conflict goes to Jira over what's there now. */
  'outbox.keepMine': command({
    host: 'main',
    title: 'Keep mine',
    input: z.object({ id }),
  }),
  /** Drops a change Jira hasn't taken and reads the issue again. */
  'outbox.discard': command({
    host: 'main',
    title: 'Discard change',
    input: z.object({ id }),
  }),
  /**
   * The title bar's list of changes not in Jira yet and of what failed to
   * sync, each with its actions.
   */
  'outbox.showChanges': command({
    host: 'window',
    title: 'Changes not in Jira…',
    palette: {
      section: 'app',
      keywords: 'outbox pending unsynced failed sync error',
    },
    input: noInput,
  }),
};

export const SYNC_COMMANDS = {
  /**
   * Reads these topics from Jira now, however fresh (⌘R: what the window
   * shows, `view.refresh`).
   */
  'sync.refresh': command({
    host: 'main',
    title: 'Refresh from Jira',
    input: z.object({ topics: z.array(topic) }),
  }),
  /** Reads a topic that failed to sync again now. */
  'sync.retry': command({
    host: 'main',
    title: 'Try again',
    input: z.object({ topic }),
  }),
  /** Reads every topic that failed to sync again now. */
  'sync.retryFailed': command({
    host: 'main',
    title: 'Retry failed syncs',
    palette: {
      section: 'app',
      title: 'Retry failed syncs from Jira',
      keywords: 'sync failed error refresh',
    },
    input: noInput,
  }),
  /** Forgets a topic's failure and stops reading it until forced (an issue that's gone). */
  'sync.dismiss': command({
    host: 'main',
    title: 'Dismiss sync error',
    input: z.object({ topic }),
  }),
  /** `sync.dismiss` for every failed read at once (old ones piled up). */
  'sync.dismissAll': command({
    host: 'main',
    title: 'Dismiss all',
    palette: {
      section: 'app',
      title: 'Dismiss failed syncs',
      keywords: 'sync failed error clear dismiss',
    },
    input: noInput,
  }),
};
