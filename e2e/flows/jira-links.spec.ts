// Issue links in Jira: a blocker linked the right way round, removed and
// undone. Against the fake Jira (e2e/fake-jira/, docs/testing.md › End to end).

import type { Page } from '@playwright/test';
import { API, expect, test, refreshAfter, allSent } from '../fake-jira';
import { openIssue, pick, press, ready, undo } from '../helpers';

/** A row of Related, by the other issue's key. */
const relatedRow = (page: Page, key: string) =>
  page.locator(`[data-testid="related-row"][data-issue-key="${key}"]`);

test('link a blocker, remove the link, undo: Jira has it the right way round', async ({
  page,
  jira,
}) => {
  const path = `${API}/issueLink`;
  await ready(page);
  await openIssue(page, 'NW-118');

  // No link yet, so no Linked work section: ⌘L links the issue shown.
  await press(page, 'Mod+L');
  await pick(page, 'blocked-by');
  await page
    .getByTestId('menu-item-issue')
    .filter({ hasText: 'NW-121' })
    .click();
  await expect(relatedRow(page, 'NW-121')).toBeVisible();
  await expect(
    page.locator('[data-testid="related-group"][data-group="Blocked by"]'),
  ).toBeVisible();

  // NW-121 blocks NW-118: made once, the right way round, nothing undone.
  const made = await jira.request({ method: 'POST', path });
  expect(made.body).toEqual({
    type: { name: 'Blocks' },
    inwardIssue: { key: 'NW-121' },
    outwardIssue: { key: 'NW-118' },
  });
  await allSent(page);
  expect(jira.received({ method: 'POST', path })).toHaveLength(1);
  expect(jira.received({ method: 'DELETE', path: /\/issueLink\// })).toEqual(
    [],
  );
  const [link] = jira.state.links;
  expect(link).toMatchObject({ inwardIssue: 'NW-121', outwardIssue: 'NW-118' });
  await expect(
    relatedRow(page, 'NW-121').getByTestId('related-row-sync'),
  ).toHaveCount(0);

  await relatedRow(page, 'NW-121').click({ button: 'right' });
  await pick(page, 'issues-remove-relation');
  const removed = await jira.request({
    method: 'DELETE',
    path: `${path}/${link.id}`,
  });
  expect(removed.body).toBeNull();
  await refreshAfter(jira, 'NW-118', removed);
  await allSent(page);
  await expect(relatedRow(page, 'NW-121')).toHaveCount(0);
  expect(jira.state.links).toEqual([]);

  await undo(page, 'Remove link from NW-118');
  const back = await jira.request({ method: 'POST', path }, 2);
  expect(back.body).toEqual(made.body);
  await allSent(page);
  await expect(relatedRow(page, 'NW-121')).toBeVisible();
  expect(jira.state.links).toEqual([
    expect.objectContaining({ inwardIssue: 'NW-121', outwardIssue: 'NW-118' }),
  ]);
});
