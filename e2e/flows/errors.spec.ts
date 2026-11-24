import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mainWindow } from '../app';
import { expect, test, type FakeJira } from '../fake-jira';
import {
  approveNextDialog,
  palette,
  press,
  ready,
  show,
  showErrors,
  sidebarStatus,
} from '../helpers';

const API = '/rest/api/3';

const errorRow = (page: Page, text: string) =>
  page.getByTestId('error-row').filter({ hasText: text });

/** A new issue in My work, which Jira refuses as it did with a draft epic. */
async function refusedCreate(page: Page, jira: FakeJira) {
  jira.failNext({ method: 'POST', path: `${API}/issue` }, 400, [], {
    parent: 'Please select valid parent issue.',
  });
  await show(page, 'myWork');
  await page.getByTestId('issue-view-controls-new-issue').click();
  await page.getByTestId('new-issue-summary').fill('Empty price list copy');
  await page.getByTestId('new-issue-create').click();
  const refused = await jira.request({ method: 'POST', path: `${API}/issue` });
  expect(refused.status).toBe(400);
}

/** Refresh Everything, with Jira's search failing once. */
async function failedSync(page: Page, jira: FakeJira) {
  jira.failNext({ method: 'GET', path: `${API}/search/jql` }, 400, [
    'The search is down for maintenance.',
  ]);
  await palette(page, 'Refresh Everything');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Refresh Everything' })
    .first()
    .click();
  await jira.request({
    method: 'GET',
    path: `${API}/search/jql`,
    where: (request) => request.status === 400,
  });
}

/** The Worklogs CSV plugin runs once, then its process dies. */
async function crashedPlugin(app: ElectronApplication, page: Page) {
  // Turning it on asks first, in main's own dialog.
  await approveNextDialog(app);
  await palette(page, 'Settings › Plugins');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Settings › Plugins' })
    .first()
    .click();
  await page
    .locator('[data-testid="plugin-row"][data-plugin="worklogs-csv"]')
    .getByTestId('plugin-row-access-read')
    .click();
  await page.keyboard.press('Escape');
  await show(page, 'timesheet');
  await page
    .locator(
      '[data-testid="plugin-action"][data-command="worklogs-csv.export"]',
    )
    .click();
  // Its process stays a while after a command: find it and end it.
  await expect
    .poll(() =>
      app.evaluate(({ app: electronApp }) => {
        const plugin = electronApp
          .getAppMetrics()
          .find((metric) => metric.name?.startsWith('Relay Plugin'));
        if (plugin) process.kill(plugin.pid);
        return !!plugin;
      }),
    )
    .toBe(true);
}

test('a refused create, a failed sync and a plugin crash stay in Errors through a restart; Retry resolves the create', async ({
  app,
  page,
  jira,
  folder,
  env,
}) => {
  await ready(page);
  // Jira keys the create, once retried, after the project's last issue.
  const made = jira.nextKey('NW');
  await refusedCreate(page, jira);
  await failedSync(page, jira);
  await crashedPlugin(app, page);

  // The sidebar's footer warns of them, beside the sync status, until the
  // page shows, and opens it.
  const warning = sidebarStatus(page).getByTestId('errors-status');
  await expect(warning.getByTestId('errors-status-count')).toHaveText('3');
  await warning.click();
  await expect(page.getByTestId('list-page-header-heading')).toHaveText(
    'Errors',
  );
  await expect(warning).toHaveCount(0);
  // Three new, under the demo's three from earlier days.
  await expect(page.getByTestId('error-row')).toHaveCount(6);
  await expect(
    errorRow(page, 'Please select valid parent issue.'),
  ).toHaveAttribute('data-issue-key', /^NEW-/);
  await expect(
    errorRow(page, 'The search is down for maintenance.'),
  ).toBeVisible();
  await expect(errorRow(page, 'stopped unexpectedly')).toBeVisible();

  // The plugin's: Restart is offered.
  await errorRow(page, 'stopped unexpectedly').click();
  await expect(page.getByTestId('error-detail-facts')).toContainText(
    'worklogs-csv',
  );
  await expect(
    page
      .getByTestId('error-detail')
      .getByRole('button', { name: 'Restart Plugin' }),
  ).toBeVisible();

  // A restart keeps them all.
  await app.close();
  const again = await electron.launch({
    args: ['.vite/build/main.cjs'],
    env: { ...process.env, RELAY_DEMO: folder, ...env },
  });
  try {
    const next = await mainWindow(again);
    next.setDefaultTimeout(10_000);
    // It opens where it was left: on Errors.
    await showErrors(next);
    const create = errorRow(next, 'Please select valid parent issue.');
    await expect(create).toHaveAttribute('data-resolved', 'false');
    await expect(errorRow(next, 'stopped unexpectedly')).toBeVisible();
    await expect(
      errorRow(next, 'The search is down for maintenance.'),
    ).toBeVisible();

    // The refused create in full, then tried again from here.
    await create.click();
    const detail = next.getByTestId('error-detail');
    await expect(detail).toContainText('Please select valid parent issue.');
    await expect(next.getByTestId('error-detail-facts')).toContainText('400');
    await expect(next.getByTestId('error-detail-facts')).toContainText(
      'Still failing',
    );
    await detail.getByRole('button', { name: 'Retry' }).click();
    const created = await jira.request({
      method: 'POST',
      path: `${API}/issue`,
      where: (request) => request.status !== 400,
    });
    expect(created.body).toMatchObject({
      fields: { summary: 'Empty price list copy' },
    });
    const resolved = errorRow(next, 'Please select valid parent issue.');
    await expect(resolved).toHaveAttribute('data-resolved', 'true');
    // It follows the issue to Jira's key.
    await expect(resolved).toHaveAttribute('data-issue-key', made);
    await expect(next.getByTestId('error-detail-facts')).toContainText(
      'Tried again and succeeded',
    );

    // ⌘K: the selection's commands, then Copy Details.
    await press(next, 'Mod+K');
    await next.getByTestId('command-palette-input').fill('Copy Error Details');
    await expect(
      next.locator(
        '[data-testid="palette-item"][data-item-id="palette:errors.copySelected"]',
      ),
    ).toBeVisible();
  } finally {
    await again.close();
  }
});

test('delete an error from its menu, then every selected one at once', async ({
  page,
}) => {
  await ready(page);
  await showErrors(page);
  const rows = page.getByTestId('error-row');
  // The demo's three.
  await expect(rows).toHaveCount(3);

  // The menu's heading is short: the issue and the source, not the message.
  const refused = errorRow(page, 'Priority is locked');
  await refused.click({ button: 'right' });
  const heading = page.getByTestId('menu-heading');
  await expect(heading).toContainText('NW-118');
  await expect(heading).not.toContainText('Priority is locked');
  await page.getByTestId('menu-item-delete-error').click();
  await expect(refused).toHaveCount(0);
  await expect(rows).toHaveCount(2);

  // Both left, selected with ⇧-click: their menu is for both.
  await rows.nth(0).click();
  await rows.nth(1).click({ modifiers: ['Shift'] });
  await rows.nth(1).click({ button: 'right' });
  await expect(heading).toHaveText('2 selected');
  await page.keyboard.press('Escape');

  // ⌘⌫ deletes the selection.
  await press(page, 'Mod+Backspace');
  await expect(rows).toHaveCount(0);
  await expect(page.getByText('No errors', { exact: true })).toBeVisible();
});
