// A rule's ask approved from the review reaches Jira: a move, and adding to
// a release by the version's id. Against the fake Jira (e2e/fake-jira/,
// docs/testing.md › End to end).

import { API, expect, test, refreshAfter, inJira, allSent } from '../fake-jira';
import type { Page } from '@playwright/test';
import {
  openIssue,
  ready,
  ruleAsks,
  sidebarStatus,
  toast,
  undo,
} from '../helpers';

const review = (page: Page) => sidebarStatus(page).getByTestId('review-status');
const approve = async (page: Page) => {
  await review(page).click();
  await page.getByTestId('rule-ask-approve').click();
};

test('approve a rule’s move, undo, and the ask is back in the review', async ({
  page,
  jira,
}) => {
  await ready(page);
  await ruleAsks(page, 'NW-220', {
    do: 'transition',
    to: { id: '10002', name: 'Done' },
  });
  await approve(page);
  await expect(toast(page)).toHaveText('Moved NW-220 to Done');

  const path = `${API}/issue/NW-220/transitions`;
  const moved = await jira.request({ method: 'POST', path });
  expect(moved.body).toEqual({ transition: { id: 'to-10002' } });
  await refreshAfter(jira, 'NW-220', moved);
  await allSent(page);
  await expect(review(page)).toHaveCount(0);
  expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '10002' });

  await undo(page, 'Move NW-220 to Done');
  const back = await jira.request({ method: 'POST', path }, 2);
  expect(back.body).toEqual({ transition: { id: 'to-3' } });
  await refreshAfter(jira, 'NW-220', back);
  await allSent(page);
  await expect(review(page)).toHaveText(/1 to review/);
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
  await approve(page);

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
  await approve(page);
  const set = await jira.request({
    method: 'PUT',
    path: `${API}/issue/NW-220`,
  });
  expect(set.body).toEqual({ fields: { fixVersions: [{ id: '10201' }] } });
});
