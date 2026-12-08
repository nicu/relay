// Playbooks (website/guide/playbooks.mdx): Start work about to run on one
// of your issues still to do, each step ticked.

import { issueRow, ready, run, show } from '../helpers';
import { expect, test } from './shots';

test('running a playbook', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'myWork');
  // NW-121 is yours, still to do: every step of Start work applies.
  await issueRow(page, 'NW-121').click();
  await run(page, 'playbooks.open', { id: 'start-work', key: 'NW-121' });
  await expect(page.getByTestId('playbook-run')).toBeVisible();
  await shot('playbooks/run');
  await page.getByTestId('playbook-run-cancel').click();
});
