// My work, Standup and Triage (website/guide/my-work-and-triage.mdx): My
// work grouped by Next, its Standup view, and Triage's suggestions.

import { issueRow, putOn, ready, show } from '../helpers';
import { expect, test } from './shots';

test('My work by Next, Standup, and Triage', async ({ page, shot }) => {
  await ready(page);
  // Next is My work's grouping until another is picked.
  await show(page, 'myWork');
  const main = page.getByTestId('window-frame-main');
  await expect(main.getByTestId('group-header-title').first()).toHaveText(
    'Others wait on you',
  );
  await shot('my-work/next');

  // The same page's other view: the standup, from what you did.
  await page.getByTestId('my-work-views-standup').click();
  await expect(page.getByTestId('my-work-views-standup')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(
    page.getByTestId('list-issues').getByTestId('group-header-title').first(),
  ).toBeVisible();
  await shot('my-work/standup');
  // Back to My work, for whoever opens it next.
  await page.getByTestId('my-work-views-my-work').click();

  // Triage: the demo's issues with evidence, where a sync would have put
  // them (src/main/demo/evidence-triage.ts).
  await putOn(page, 'triage', ['NW-310', 'NW-312']);
  await show(page, 'triage');
  await issueRow(page, 'NW-310').click();
  await expect(page.getByTestId('triage-suggestions')).toBeVisible();
  await shot('my-work/triage');
});
