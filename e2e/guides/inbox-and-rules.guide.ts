// Inbox and rules (website/guide/inbox-and-rules.mdx): working through
// Inbox, a rule's change waiting for approval, the Rules page and a rule.

import { inboxRow, ready, ruleAsks, show } from '../helpers';
import { expect, test } from './shots';

const rule = (page: import('@playwright/test').Page, name: string) =>
  page.locator(`[data-testid="rule-row"][data-rule-name="${name}"]`);

test('Inbox, an ask, and the rules', async ({ page, folder, shot }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-panel-head')).toBeVisible();
  await shot('inbox/inbox');

  await ruleAsks(page, folder, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  await inboxRow(page, 'NW-220').click();
  await expect(page.getByTestId('issue-reason-ask')).toHaveText('Move to Done');
  await shot('inbox/ask');

  await show(page, 'rules');
  await rule(page, 'Mentioned me').click();
  await expect(page.getByTestId('input-rule-name')).toHaveValue('Mentioned me');
  await expect(page.getByTestId('rule-action-row')).toBeVisible();
  await shot('inbox/rule');
});
