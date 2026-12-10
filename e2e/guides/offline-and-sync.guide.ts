// Offline and sync (website/guide/offline-and-sync.mdx): a change Jira
// refuses, shown as Not saved in Jira's words.

import {
  choose,
  dismissNotice,
  issuePriority,
  openIssue,
  ready,
  sidebarStatus,
} from '../helpers';
import { expect, test } from './shots';

test('a change Jira refuses', async ({ page, jira, shot }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  jira.failNext({ method: 'PUT', path: '/rest/api/3/issue/NW-118' }, 400, [], {
    priority: 'Priority is locked while the release is frozen.',
  });
  await choose(page, issuePriority(page), 'low');
  await dismissNotice(page, 'Jira refused a change on NW-118');
  const status = sidebarStatus(page).getByTestId('sync-status');
  await expect(status).toHaveAttribute('title', '1 change refused by Jira');
  await status.click();
  await expect(sidebarStatus(page).getByTestId('outbox-change')).toContainText(
    'Priority is locked while the release is frozen.',
  );
  await shot('sync/refused');
});
