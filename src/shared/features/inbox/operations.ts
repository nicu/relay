// Inbox (docs/rules.md): triage on explicit items, read state, and the list
// itself. Local only: nothing here reaches Jira. The window's Done, Not mine
// and Snooze resolve the selection, then run these.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { command, mutation, noInput, query, typed } from '../../operations';
import { topics } from '../../data/topics';
import type { Inbox, InboxDisplay, SnoozeCondition } from '../../data/inbox';

const ids = z.array(z.string());
/** Stored as given and read back by the wake check, as before. */
const condition = typed<SnoozeCondition>();

export const INBOX_COMMANDS = {
  'inbox.wake': command({
    effect: 'local',
    host: 'main',
    title: 'Bring back',
    input: z.object({ ids }),
  }),
  /** These items done: they leave Inbox (an undo step from a window). */
  'inbox.done': command({
    effect: 'local',
    host: 'main',
    title: 'Done',
    input: z.object({ ids }),
  }),
  /** These items Not mine: they leave Inbox (an undo step from a window). */
  'inbox.dismiss': command({
    effect: 'local',
    host: 'main',
    title: 'Not mine',
    input: z.object({ ids }),
  }),
  /** These items snoozed until a time or a condition (an undo step from a window). */
  'inbox.snooze': command({
    effect: 'local',
    host: 'main',
    title: 'Snooze',
    input: z.object({
      ids,
      until: z.number().optional(),
      condition: condition.optional(),
    }),
  }),
  /** Changes some of the inbox's display options. */
  'inbox.setDisplay': command({
    host: 'main',
    title: 'Inbox view options',
    // Merged into the stored options and normalised (`normalizeInboxDisplay`),
    // which drops what isn't one, as before.
    input: z.object({ change: typed<Partial<InboxDisplay>>() }),
  }),
  // Inbox: act on the selected items.
  'inbox.doneSelected': command({
    keys: 'E',
    host: 'window',
    title: 'Done',
    palette: { appliesTo: 'inboxItem' },
    input: noInput,
  }),
  'inbox.dismissSelected': command({
    keys: 'Alt+N',
    host: 'window',
    title: 'Not mine',
    palette: { appliesTo: 'inboxItem' },
    input: noInput,
  }),
  'inbox.snoozeSelected': command({
    keys: 'H',
    host: 'window',
    title: 'Snooze…',
    palette: { appliesTo: 'inboxItem' },
    input: noInput,
  }),
  /** Snoozes the selected items until a time or a condition. */
  'inbox.snoozeSelectedUntil': command({
    host: 'window',
    title: 'Snooze',
    input: z.object({
      until: z.number().optional(),
      condition: condition.optional(),
    }),
  }),
  /** Opens an item again after an undo brought it back. */
  'inbox.reveal': command({
    host: 'window',
    title: 'Show in Inbox',
    input: z.object({ ids }),
  }),
  'inbox.comment': command({
    keys: 'Alt+C',
    host: 'window',
    title: 'Comment',
    palette: { appliesTo: 'inboxItem', single: true, title: 'Comment' },
    input: noInput,
  }),
  /** Marks the selected items read, or unread if they all are read. */
  'inbox.toggleReadSelected': command({
    keys: 'U',
    host: 'window',
    title: 'Mark as read/unread',
    palette: { appliesTo: 'inboxItem' },
    input: noInput,
  }),
  /** These items read if any is unread, else back to unread. */
  'inbox.toggleRead': command({
    host: 'main',
    title: 'Mark as read/unread',
    input: z.object({ ids }),
  }),
  /** An Inbox item unread again from one of its changes (`from`, epoch ms) on. */
  'inbox.markUnreadFrom': command({
    host: 'main',
    title: 'Mark as unread from here',
    input: z.object({ id: z.string(), from: z.number() }),
  }),
  // Inbox: act on every listed item (the ⋯ menu).
  'inbox.markAllRead': command({
    // View keys: the inbox list handles them while it has focus. They act on
    // its ticked rows, else the open item. ⇧ is the same on all of them.
    keys: 'Alt+Shift+U',
    host: 'main',
    title: 'Mark all as read',
    palette: { section: 'inbox' },
    input: noInput,
  }),
  'inbox.markAllUnread': command({
    host: 'main',
    title: 'Mark all as unread',
    palette: { section: 'inbox' },
    input: noInput,
  }),
  /** Marks every read item done. */
  'inbox.clearRead': command({
    keys: 'Mod+Alt+Backspace',
    host: 'main',
    title: 'Clear all read',
    palette: { section: 'inbox' },
    input: noInput,
  }),
  /** Marks every item done. */
  'inbox.clearAll': command({
    host: 'main',
    title: 'Clear all',
    palette: { section: 'inbox' },
    input: noInput,
  }),
  /** Shows or hides the Snoozed section. */
  'inbox.toggleSnoozed': command({
    host: 'window',
    title: 'Show snoozed',
    palette: { section: 'inbox', title: 'Show/hide snoozed' },
    input: noInput,
  }),
};

export const INBOX_MUTATIONS = {
  /** Marks items read up to their newest event. */
  inboxMarkRead: mutation({
    access: 'local',
    input: z.object({ ids }),
    touches: [topics.inbox()],
  }),
  /**
   * Marks items unread: all of each item, or from one event on (`from`, the
   * event's time, for a single item).
   */
  inboxMarkUnread: mutation({
    access: 'local',
    input: z.object({ ids, from: z.number().optional() }),
    touches: [topics.inbox()],
  }),
  /** Marks every listed (not snoozed) item read, or unread. */
  inboxMarkAll: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({ read: z.boolean() }),
    touches: [topics.inbox()],
  }),
  /** Clears items until something new happens on them. */
  inboxClear: mutation({
    access: windowOnly('local', 'command'),
    input: z.object({ ids, how: z.enum(['done', 'dismissed']) }),
    touches: [topics.inbox()],
  }),
  /** Marks every listed (not snoozed) item done, or only the read ones. */
  inboxClearAll: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({ onlyRead: z.boolean().optional() }),
    touches: [topics.inbox()],
  }),
  /** Hides items until a time or a condition, whichever is given. */
  inboxSnooze: mutation({
    access: windowOnly('local', 'command'),
    input: z.object({
      ids,
      until: z.number().optional(),
      condition: condition.optional(),
    }),
    touches: [topics.inbox()],
  }),
  /** Brings snoozed items back now. */
  inboxWake: mutation({
    access: windowOnly('local', 'command'),
    input: z.object({ ids }),
    touches: [topics.inbox()],
  }),
};

export const INBOX_QUERIES = {
  /** The inbox, as of now. */
  inbox: query({
    access: 'read',
    input: z.object({}),
    output: typed<Inbox>(),
    reads: [
      'event_levels',
      'inbox_events',
      'inbox_state',
      'issues',
      'rule_asks',
      'rule_matches',
      'rules',
      'settings',
      'sync_state',
      'worklogs',
    ],
    topic: () => topics.inbox(),
  }),
};
