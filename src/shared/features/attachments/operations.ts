// Attachments (features/attachments.ts): images show in the app, every
// other file opens in Jira in the browser.

import { z } from 'zod';
import { command, noInput } from '../../operations';

export const ATTACHMENT_COMMANDS = {
  /** Opens an attachment in Jira (the browser downloads it). */
  'attachments.openInJira': command({
    host: 'main',
    title: 'Open attachment in Jira',
    input: z.object({ id: z.string() }),
  }),
  /** Copies a PNG or JPEG attachment, whole, as a picture (`copyableImage`). */
  'attachments.copyImage': command({
    host: 'main',
    title: 'Copy image',
    input: z.object({ id: z.string() }),
  }),
  /** Deletes cached images not viewed in the last 7 days. */
  'attachments.clearOld': command({
    host: 'main',
    title: 'Clear attachments older than 7 days',
    palette: { section: 'app', keywords: 'cache images storage space' },
    input: noInput,
  }),
  /** Deletes cached images over 5 MB. */
  'attachments.clearLarge': command({
    host: 'main',
    title: 'Clear attachments over 5 MB',
    palette: { section: 'app', keywords: 'cache images storage space' },
    input: noInput,
  }),
  /** Deletes every cached image. */
  'attachments.clearAll': command({
    host: 'main',
    title: 'Clear attachment cache',
    palette: { section: 'app', keywords: 'cache images storage space' },
    input: noInput,
  }),
};
