// A rule's ask approved from Inbox reaches Jira: a move, and adding to a
// release by the version's id. Against the fake Jira (e2e/fake-jira/,
// docs/testing.md › End to end).

import { API, expect, test, refreshAfter, inJira, allSent } from '../fake-jira';
import { inboxRow, openIssue, ready, ruleAsks, toast, undo } from '../helpers';

test('approve a rule’s move, undo, and the ask is back in Inbox', async ({
  page,
  jira,
}) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  const ask = inboxRow(page, 'NW-220');
  await ask.click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(toast(page)).toHaveText('Moved NW-220 to Done');

  const path = `${API}/issue/NW-220/transitions`;
  const moved = await jira.request({ method: 'POST', path });
  expect(moved.body).toEqual({ transition: { id: 'to-10002' } });
  await refreshAfter(jira, 'NW-220', moved);
  await allSent(page);
  await expect(ask).toHaveCount(0);
  expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '10002' });

  await undo(page, 'Move NW-220 to Done');
  const back = await jira.request({ method: 'POST', path }, 2);
  expect(back.body).toEqual({ transition: { id: 'to-3' } });
  await refreshAfter(jira, 'NW-220', back);
  await allSent(page);
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId('inbox-item-summary')).toHaveText(
    'Move to Done',
  );
  expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '3' });
});

test('approve a rule’s “add to release”: Jira gets the version’s id', async ({
  page,
  jira,
}) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'add_to_release',
    version: '4.2',
  });
  await inboxRow(page, 'NW-220').click();
  await page.getByRole('button', { name: 'Approve' }).click();

  const set = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220`,
  });
  // Jira takes ids: the version objects sent before were refused.
  expect(set.body).toEqual({ fields: { fixVersions: [{ id: '10201' }] } });
  expect(set.status).toBe(204);
  await refreshAfter(jira, 'NW-220', set);
  await allSent(page);
  expect(inJira(jira, 'NW-220').fields.fixVersions).toMatchObject([
    { id: '10201', name: '4.2' },
  ]);
  await openIssue(page, 'NW-220');
  await expect(
    page.getByTestId('issue-rail').getByTestId('issue-fix-versions-value'),
  ).toHaveText('4.2');
});

test('approve a rule’s “add to release” of the next unreleased version', async ({
  page,
  jira,
}) => {
  // "Next unreleased" is Jira's first unreleased version: 4.2 here.
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'add_to_release',
    version: 'next_unreleased',
  });
  await inboxRow(page, 'NW-220').click();
  await page.getByRole('button', { name: 'Approve' }).click();
  const set = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220`,
  });
  expect(set.body).toEqual({ fields: { fixVersions: [{ id: '10201' }] } });
});
