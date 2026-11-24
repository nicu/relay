// Worklogs in Jira: edited and deleted, each undone, read back through what
// changed since. Against the fake Jira (e2e/fake-jira/, docs/testing.md › End
// to end).

import type { Page } from '@playwright/test';
import {
  API,
  expect,
  type Received,
  test,
  inJira,
  allSent,
} from '../fake-jira';
import { palette, pick, press, ready, show, undo } from '../helpers';

/** The time a worklog write sends, as Jira takes it: `started` with its offset. */
const worklogBody = (seconds: number) => ({
  started: expect.stringMatching(
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d{4}$/,
  ),
  timeSpentSeconds: seconds,
});

/** A week's worklogs as the app asks Jira for them. */
const WEEK_SEARCH = {
  method: 'GET',
  path: `${API}/search/jql`,
  where: (read: Received) => read.query.jql?.startsWith('worklogAuthor'),
};

/** Refresh all from Jira, from the palette, as a user asks for it. */
async function refreshEverything(page: Page) {
  await palette(page, 'Refresh all lists');
  await press(page, 'Enter');
}

test('edit and delete a worklog, each undone, read back through what changed since', async ({
  page,
  jira,
}) => {
  // Searches bring ten worklogs inline: NW-118, NW-204 and NW-215 have more,
  // so a week holding them reads the rest another way.
  jira.inlineWorklogs(10);
  await ready(page);
  await show(page, 'timesheet');
  await page.getByTestId('week-header-previous').click();
  const block = page
    .locator('[data-testid="worklog-block"][data-issue-key="NW-220"]')
    .first();
  await expect(block).toBeVisible();
  const before = await block.getByTestId('worklog-block-duration').innerText();

  // The week's first read from Jira: each of those issues' worklogs.
  await refreshEverything(page);
  await jira.request(WEEK_SEARCH);
  await jira.request({ method: 'GET', path: `${API}/issue/NW-204/worklog` });
  expect(jira.received({ path: /^\/rest\/api\/3\/worklog\// })).toEqual([]);

  await block.click({ button: 'right' });
  await pick(page, 'worklogs-edit');
  await page.getByTestId('worklog-fields-duration').fill('3h 15m');
  await page.getByTestId('log-time-submit').click();
  const edited = await jira.request({
    method: 'PUT',
    path: /\/issue\/NW-220\/worklog\/\d+$/,
  });
  expect(edited.body).toEqual(worklogBody(11_700));
  const id = edited.path.split('/').at(-1);
  const worklog = () =>
    inJira(jira, 'NW-220').worklogs.find((one) => one.id === id);
  await allSent(page);
  expect(worklog()?.timeSpentSeconds).toBe(11_700);
  // Meanwhile someone makes NW-204's worklogs 7h each in Jira.
  const theirs = inJira(jira, 'NW-204').worklogs;
  for (const one of theirs) {
    one.timeSpentSeconds = 7 * 3600;
    one.updated = new Date().toISOString();
  }

  // Read again: only what changed since, site-wide, then those in full.
  await refreshEverything(page);
  await jira.request(WEEK_SEARCH, 2);
  await jira.request({ method: 'GET', path: `${API}/worklog/updated` });
  await jira.request({ method: 'GET', path: `${API}/worklog/deleted` });
  const changed = await jira.request({
    method: 'POST',
    path: `${API}/worklog/list`,
  });
  expect((changed.body as { ids: number[] }).ids.sort()).toEqual(
    [id, ...theirs.map((one) => one.id)].map(Number).sort(),
  );
  // Not each issue's worklogs again: no week's read twice. (This week's,
  // read on opening the Timesheet, holds enough of NW-204 to read it too on
  // some days, so it may read once more than the shown week.)
  const weeks = jira
    .received({ method: 'GET', path: `${API}/issue/NW-204/worklog` })
    .map((read) => read.query.startedAfter);
  expect(weeks).toEqual([...new Set(weeks)]);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(
    '3h 15m',
  );
  await expect(
    page
      .locator('[data-testid="worklog-block"][data-issue-key="NW-204"]')
      .first()
      .getByTestId('worklog-block-duration'),
  ).toHaveText('7h');

  await undo(page, /NW-220/);
  const unedited = await jira.request({ method: 'PUT', path: edited.path }, 2);
  const { started, timeSpentSeconds } = unedited.body as {
    started: string;
    timeSpentSeconds: number;
  };
  expect(unedited.body).toEqual(worklogBody(timeSpentSeconds));
  expect(timeSpentSeconds).not.toBe(11_700);
  await allSent(page);
  expect(worklog()?.timeSpentSeconds).toBe(timeSpentSeconds);
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(before);

  await block.click({ button: 'right' });
  await pick(page, 'worklogs-delete');
  const deleted = await jira.request({ method: 'DELETE', path: edited.path });
  expect(deleted.body).toBeNull();
  await allSent(page);
  expect(worklog()).toBeUndefined();

  await undo(page, /NW-220/);
  const restored = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-220/worklog`,
  });
  expect(restored.body).toEqual({ started, timeSpentSeconds });
  await allSent(page);
  expect(inJira(jira, 'NW-220').worklogs.at(-1)).toMatchObject({
    started,
    timeSpentSeconds,
  });
  await expect(block.getByTestId('worklog-block-duration')).toHaveText(before);
});
