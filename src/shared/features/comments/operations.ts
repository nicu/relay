// Comments on an issue: replying, editing and files in the composer where
// the issue is shown; deleting, through the outbox (the writes themselves
// are the issue's: `issueCommentAdd`, `issueCommentEdit`, `issueCommentDelete`).

import { z } from 'zod';
import { command, typed } from '../../operations';
import type { BatchOutcome } from '../../batch';

const key = z.string();

export const COMMENT_COMMANDS = {
  /**
   * Puts the composer of the issue shown on a reply: its cursor there, the
   * comment's author mentioned. Without an id, the comment Inbox opened at,
   * else the last one by someone else.
   */
  'comments.reply': command({
    // The comment under a thread's cursor, or the one an Inbox row is about.
    keys: 'Alt+R',
    host: 'window',
    title: 'Reply to comment',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Reply to the last comment on {key}',
      keywords: 'answer respond mention',
    },
    input: z.object({ key, id: z.string().optional() }),
  }),
  /** Picks files for the comment being written on the issue, into its text. */
  'comments.attachFile': command({
    keys: 'Mod+Alt+U',
    host: 'window',
    title: 'Add file to comment…',
    palette: {
      appliesTo: 'issue',
      single: true,
      title: 'Add a file to my comment on {key}…',
      keywords: 'upload attachment image screenshot document',
    },
    input: z.object({ key }),
  }),
  /** Opens one of the user's comments for editing, where it is shown. */
  'comments.edit': command({
    host: 'window',
    title: 'Edit comment',
    input: z.object({ key, id: z.string() }),
  }),
  /** Deletes a comment (undoable). */
  'comments.delete': command({
    host: 'main',
    title: 'Delete comment',
    input: z.object({ key, id: z.string() }),
    output: typed<BatchOutcome>(),
  }),
};
