import { expect, test } from '../app';
import { issueRow, ready, show } from '../helpers';

// Who waits on the user's issues (shared/handover.ts), on My work, on the demo: a Thursday, its seed's day off the next weekday (Friday). Waiting on
// the user: Tom (NW-204 blocks his NW-212), Sam (who handed NW-112 over for
// review) and Priya (who mentioned the user on NW-118 since they last
// commented).
const NOW = '2026-11-19T10:30';
test.use({ env: { RELAY_DEMO_NOW: NOW } });

test.beforeEach(async ({ page }) => {
  // The window's clock at the same moment as main's.
  await page.clock.setFixedTime(new Date(NOW));
  await page.reload();
  await ready(page);
});

test('My work says who waits on each issue, and a red banner says whom a picked one blocks', async ({
  page,
}) => {
  await show(page, 'myWork');
  // The day before a day off: a notice, nothing to press.
  await expect(
    page.getByTestId('handover-notice').getByTestId('handover-notice-text'),
  ).toHaveText(/^You’re off tomorrow \(.+\)\.$/);
  // What blocks others in red, who else waits as a pill.
  await expect(
    issueRow(page, 'NW-204').getByTestId('issue-row-blocking'),
  ).toHaveText('Blocks NW-212');
  await expect(
    issueRow(page, 'NW-112').getByTestId('issue-row-tag'),
  ).toHaveText(/asked your review$/);
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-tag'),
  ).toHaveText(/mentioned you$/);

  // Peeked (Space): whom it blocks over its details, the blocked issue a
  // link; no buttons.
  await issueRow(page, 'NW-204').click();
  await page.keyboard.press('Space');
  const reason = page.getByTestId('issue-reason-rule-text');
  await expect(reason).toHaveText(/^Blocks NW-212 \(.+\)$/);
  await expect(reason.getByText('NW-212')).toBeVisible();
  await expect(page.getByTestId('issue-reason-action')).toHaveCount(0);

  // One that blocks nobody: no banner, however much someone waits on it.
  // The peek follows the row picked.
  await issueRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Price list error states',
  );
  await expect(page.getByTestId('issue-reason')).toHaveCount(0);
});

test.describe('on a day with no day off ahead', () => {
  // A Saturday: not a working day, so no notice.
  const SATURDAY = '2026-11-21T10:30';
  test.use({ env: { RELAY_DEMO_NOW: SATURDAY } });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(SATURDAY));
    await page.reload();
    await ready(page);
  });

  test('who waits shows any day', async ({ page }) => {
    await show(page, 'myWork');
    await expect(page.getByTestId('handover-notice')).toHaveCount(0);
    await expect(
      issueRow(page, 'NW-204').getByTestId('issue-row-blocking'),
    ).toHaveText('Blocks NW-212');
  });
});
