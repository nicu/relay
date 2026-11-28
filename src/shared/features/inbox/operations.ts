// Inbox (docs/rules.md): triage on explicit items, read state, and the list
// itself. Local only: nothing here reaches Jira. The window's Done, Not mine
// and Snooze resolve the selection, then run these.

import { z } from 'zod';
import { command, mutation, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Inbox, SnoozeCondition } from '../../data/inbox';

const ids = z.array(z.string());
/** Stored as given and read back by the wake check, as before. */
const condition = typed<SnoozeCondition>();

export const INBOX_COMMANDS = {
  'inbox.wake': command({
    host: 'main',
    title: 'Bring back',
    input: z.object({ ids }),
  }),
  /** These items done: they leave Inbox (an undo step from a window). */
  'inbox.done': command({
    host: 'main',
    title: 'Done',
    input: z.object({ ids }),
  }),
  /** These items Not mine: they leave Inbox (an undo step from a window). */
  'inbox.dismiss': command({
    host: 'main',
    title: 'Not mine',
    input: z.object({ ids }),
  }),
  /** These items snoozed until a time or a condition (an undo step from a window). */
  'inbox.snooze': command({
    host: 'main',
    title: 'Snooze',
    input: z.object({
      ids,
      until: z.number().optional(),
      condition: condition.optional(),
    }),
  }),
};

export const INBOX_MUTATIONS = {
  /** Marks items read up to their newest event. */
  inboxMarkRead: mutation({
    input: z.object({ ids }),
    touches: [topics.inbox()],
  }),
  /**
   * Marks items unread: all of each item, or from one event on (`from`, the
   * event's time, for a single item).
   */
  inboxMarkUnread: mutation({
    input: z.object({ ids, from: z.number().optional() }),
    touches: [topics.inbox()],
  }),
};

export const INBOX_QUERIES = {
  /** The inbox, as of now. */
  inbox: query({
    input: z.object({}),
    output: typed<Inbox>(),
    topic: () => topics.inbox(),
  }),
};
