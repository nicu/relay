// The attachment cache's row in Settings › Data & privacy.

import { settingRow } from '../../preferences';

export const ATTACHMENTS_ROWS = [
  settingRow({
    section: 'data',
    group: 'data.storage',
    order: 30,
    id: 'data.attachmentCache',
    label: 'Attachment cache',
    paletteLabel: 'Attachment cache',
    description:
      'Keeps images and videos you view for offline viewing, up to the limit; the least recently viewed go first. Other files open in Jira.',
    control: { type: 'attachment-cache' },
  }),
];
