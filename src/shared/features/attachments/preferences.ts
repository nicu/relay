// The attachment cache (Settings › Data & privacy › Attachment cache).

import { bool, oneOf, preference } from '../../preferences';

export const ATTACHMENTS_PREFERENCES = {
  /** Keep viewed images on disk; off: fetched from Jira each time. */
  cacheAttachments: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** The cache's size limit; the least recently viewed go first. */
  attachmentsMaxMB: preference<250 | 500 | 1000 | 2000>({
    default: 500,
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, [250, 500, 1000, 2000] as const, fallback),
  }),
};
