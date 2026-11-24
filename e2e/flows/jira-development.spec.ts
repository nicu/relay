// Development: what GitHub reports through Jira, offline first, then read
// again. Against the fake Jira (e2e/fake-jira/, docs/testing.md › End to end).

import { expect, test, inJira } from '../fake-jira';
import {
  issueRow,
  openEpic,
  openIssue,
  outbound,
  palette,
  press,
  ready,
} from '../helpers';

test('Development shows what GitHub reports through Jira, offline first, then read again', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  // An epic's rows carry their pull request, from what's stored.
  await openEpic(page, 'NW-100');
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-pull-request'),
  ).toHaveText('#44');
  await expect(
    issueRow(page, 'NW-121').getByTestId('issue-row-pull-request'),
  ).toHaveCount(0);

  await openIssue(page, 'NW-118');
  const development = page.getByTestId('issue-development');
  const pr = development.locator(
    '[data-testid="dev-row"][data-kind="pull-request"]',
  );
  await expect(pr).toContainText('#44 NW-118 Price list error states');
  await expect(pr.getByTestId('dev-row-pill')).toHaveText('In review');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="branch"]'),
  ).toHaveText('feature/NW-118-price-list-errors');
  await expect(
    development.locator('[data-testid="dev-row"][data-kind="commits"]'),
  ).toContainText('2 commits');

  // Meanwhile the pull request is approved and merged on GitHub.
  const pullRequest = inJira(jira, 'NW-118').development?.pullRequests[0];
  if (!pullRequest) throw new Error('NW-118 has no pull request.');
  pullRequest.status = 'merged';
  delete pullRequest.review;
  await palette(page, 'Refresh issue NW-118');
  await press(page, 'Enter');
  await jira.request({
    path: '/rest/dev-status/latest/issue/detail',
    where: (read) =>
      read.query.issueId === inJira(jira, 'NW-118').id &&
      read.query.dataType === 'pullrequest',
  });
  await expect(pr.getByTestId('dev-row-pill')).toHaveText('Merged');

  // A row opens on GitHub (demo mode records the link instead).
  await pr.click();
  await expect
    .poll(() => outbound(app))
    .toContainEqual({
      kind: 'open',
      target: 'https://github.com/example/northwind/pull/44',
    });
});
