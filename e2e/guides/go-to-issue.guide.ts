// Go to issue (website/guide/go-to-issue.mdx): ⌘P with your recent issues
// first, a search across what's stored and Jira, and the filters.

import type { Page } from '@playwright/test';
import { openIssue, press, ready } from '../helpers';
import { expect, test } from './shots';

const pill = (page: Page, id: string) =>
  page.locator(`[data-testid="quick-open-pill"][data-pill-id="${id}"]`);

test('recent first, a search, and the filters', async ({
  page,
  jira,
  shot,
}) => {
  await ready(page);
  // A few issues opened, so Recent has something to show.
  await openIssue(page, 'NW-204');
  await openIssue(page, 'NW-221');
  await openIssue(page, 'NW-118');
  // Opening's toast goes by itself; the shots are of ⌘P alone.
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

  await press(page, 'Mod+P');
  const sheet = page.getByTestId('quick-open');
  await expect(sheet.getByText('Recent')).toBeVisible();
  await expect(sheet.getByTestId('palette-item').first()).toBeVisible();
  await shot('go-to-issue/recent');

  // Stored matches at once; Jira's text search once typing pauses.
  const input = page.getByTestId('quick-open-input');
  await input.fill('shipment');
  await jira.request({
    path: /\/search\/jql$/,
    where: (request) =>
      `${request.query.jql ?? ''} ${JSON.stringify(request.body)}`.includes(
        'text ~',
      ),
  });
  await expect(sheet.getByText('Best matches')).toBeVisible();
  await shot('go-to-issue/search');

  // The filters: only what isn't done, words in comments only.
  await input.fill('design');
  await pill(page, 'state:open').click();
  await pill(page, 'scope:comment').click();
  await expect(pill(page, 'scope:comment')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sheet.getByTestId('palette-item').first()).toBeVisible();
  await shot('go-to-issue/filters');
});
