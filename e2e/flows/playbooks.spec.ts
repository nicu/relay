import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { palette, paletteRun, preferences, ready } from '../helpers';

// Playbooks' triggers (docs/plans/playbooks.md › Triggers): which playbook a
// new branch or a merge offers, set on the playbook itself, one per trigger.

const row = (page: Page, name: string) =>
  page.locator(`[data-testid="playbook-row"][data-playbook-name="${name}"]`);
const trigger = (page: Page, which: 'branch' | 'merge') =>
  page.locator(
    `[data-testid="playbook-form-trigger"][data-trigger="${which}"]`,
  );

test('a playbook is offered on a merge from its editor and ⌘K', async ({
  page,
}) => {
  await ready(page);
  // Playbooks has no shortcut: Go to from the palette, as a user does.
  await palette(page, 'Playbooks');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('playbooks-page')).toBeVisible();
  await row(page, 'Start work').click();

  // The starters: Start work on a new branch, Ready for review on a merge.
  await expect(trigger(page, 'branch')).toBeChecked();
  await expect(trigger(page, 'merge')).not.toBeChecked();

  await trigger(page, 'merge').check({ force: true });
  await expect
    .poll(async () => (await preferences(page)).mergePlaybook)
    .toBe('start-work');

  // ⌘K on the open playbook takes it off again: a merge offers nothing.
  await paletteRun(page, '>Offer on a Merge');
  await expect
    .poll(async () => (await preferences(page)).mergePlaybook)
    .toBe('');
  await expect(trigger(page, 'merge')).not.toBeChecked();
});
