import type { ElectronApplication, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test } from '../app';
import {
  issueRow,
  openIssue,
  openPluginSettings,
  openPluginView,
  palette,
  pick,
  press,
  ready,
  setPluginAccess,
  show,
  toast,
} from '../helpers';

/** The files demo mode was asked to open (it records them instead). */
const opened = (app: ElectronApplication) =>
  app.evaluate(() =>
    (
      globalThis as unknown as Record<
        string,
        { records(): { kind: string; target: string }[] }
      >
    ).__relayOutbound
      .records()
      .filter((record) => record.kind === 'openPath')
      .map((record) => record.target),
  );

const exportButton = (page: Page) =>
  page.locator(
    '[data-testid="plugin-action"][data-command="worklogs-csv.export"]',
  );

const setAccess = (
  page: Page,
  access: 'off' | 'read' | 'read-write',
  plugin = 'worklogs-csv',
) => setPluginAccess(page, access, plugin);

/** The last file opened, once there are `count`, as lines. */
async function lastCsv(app: ElectronApplication, count: number) {
  await expect.poll(async () => (await opened(app)).length).toBe(count);
  const path = (await opened(app)).at(-1)!;
  return { path, lines: readFileSync(path, 'utf8').trimEnd().split('\n') };
}

test('Export CSV: a plugin’s button on the Timesheet exports the month it shows', async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'timesheet');
  // Off until turned on: nothing drawn.
  await expect(exportButton(page)).toHaveCount(0);

  await setAccess(page, 'read');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toBeVisible();

  // Last week is always logged in the seed.
  await page.getByTestId('week-header-previous').click();
  await expect(page.getByTestId('worklog-block').first()).toBeVisible();
  await exportButton(page).click();
  await expect(toast(page)).toContainText(
    /Exported [A-Z][a-z]+ \d{4} · \d+ issues? · \d+h/,
  );
  const week = await lastCsv(app, 1);
  expect(week.path).toMatch(/worklogs-\d{4}-\d\d\.csv$/);
  expect(week.lines[0]).toBe('Issue,Duration');
  expect(week.lines[1]).toMatch(/^"?\[[A-Z]+-\d+\]: .+,\d+(h|m)/);
  expect(week.lines.at(-1)).toMatch(/^,\d+h( \d+m)?$/);

  // The day and the month of the same date export the same month.
  await page.getByTestId('week-header-range-day').click();
  await exportButton(page).click();
  const day = await lastCsv(app, 2);
  await page.getByTestId('week-header-range-month').click();
  await exportButton(page).click();
  const month = await lastCsv(app, 3);
  expect(day).toEqual(week);
  expect(month).toEqual(week);

  // ⌘K offers it while the Timesheet shows.
  await palette(page, 'Export Timesheet Month as CSV');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Export Timesheet Month as CSV' })
    .first()
    .click();
  await lastCsv(app, 4);
});

test('Export CSV folds into ⋯ first, and goes when turned off', async ({
  app,
  page,
}) => {
  await ready(page);
  await setAccess(page, 'read');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toBeVisible();

  // Narrowed until something first folds: the plugin's button, before Drafts
  // and View. Folded items wait out of sight in the header's stash.
  const header = page.getByTestId('week-header');
  const stashed = header.locator('[aria-hidden="true"]');
  const more = page.getByTestId('week-header-more');
  for (let width = 1400; width >= 700; width -= 20) {
    await app.evaluate(({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
      window?.setSize(size, 800);
    }, width);
    await page.waitForTimeout(50);
    if (await more.isVisible()) break;
  }
  await expect(more).toBeVisible();
  await expect(
    stashed.locator('[data-command="worklogs-csv.export"]'),
  ).toHaveCount(1);
  // The ⋯ takes room as it comes, so Drafts may go with it; View stays.
  await expect(stashed.getByTestId('week-header-view')).toHaveCount(0);
  await more.click();
  await pick(page, 'export-month-as-csv');
  await lastCsv(app, 1);

  await setAccess(page, 'off');
  await show(page, 'timesheet');
  await expect(exportButton(page)).toHaveCount(0);
  await press(page, 'Mod+K');
  await page.getByTestId('command-palette-input').fill('Export Timesheet');
  // Only its own row: the Jira lookup row echoes what was typed.
  await expect(
    page.locator('[data-item-id="palette:plugin:worklogs-csv.export"]'),
  ).toHaveCount(0);
});

// Issue Tools (src/plugins/issue-tools): one plugin in every slot but the
// Timesheet's, writing through Ask before writing.

/**
 * Main's dialogs answered from a queue, each answer `[button, "Don't ask
 * again" ticked]`; every question asked is kept, to count.
 */
const answerDialogs = (
  app: ElectronApplication,
  answers: [number, boolean][],
) =>
  app.evaluate(({ dialog }, queue) => {
    const held = globalThis as unknown as { __asked: string[] };
    held.__asked = [];
    dialog.showMessageBox = (async (...args: unknown[]) => {
      const options = args.at(-1) as { message: string };
      held.__asked.push(options.message);
      const [response, checked] = queue.shift() ?? [1, false];
      return { response, checkboxChecked: checked };
    }) as typeof dialog.showMessageBox;
  }, answers);

const asked = (app: ElectronApplication) =>
  app.evaluate(
    () => (globalThis as unknown as { __asked: string[] }).__asked.length,
  );

const issueTools = '[data-plugin="issue-tools"]';
const badge = (page: Page, key: string) =>
  issueRow(page, key).locator(
    '[data-testid="plugin-badge"][data-command="issue-tools.badges"]',
  );
const statusItem = (page: Page) =>
  page.locator('[data-testid="nav-row"][data-item-id="issue-tools.openCount"]');
const railSection = (page: Page) =>
  page.locator(
    '[data-testid="plugin-section"][data-command="issue-tools.age"]',
  );

async function followUp(page: Page, key: string) {
  await issueRow(page, key).click({ button: 'right' });
  await pick(page, 'add-follow-up-label');
}

test('Issue Tools: its settings, status bar, menus, badges, Copy as, rail and ⌘K, all gone when off', async ({
  app,
  page,
}) => {
  await ready(page);
  await expect(statusItem(page)).toHaveCount(0);

  // settings.page: its fields under its row once on, a secret to the keychain.
  await setAccess(page, 'read-write', 'issue-tools');
  await openPluginSettings(page);
  const settings = page.locator(`[data-testid="plugin-setting"]${issueTools}`);
  await expect(settings).toHaveCount(5);
  const ask = page.getByTestId('plugin-ask-before-write');
  await expect(ask).toHaveAttribute('aria-checked', 'true');
  const secret = page.locator(
    `[data-testid="plugin-setting"]${issueTools}[data-key="token"] input`,
  );
  await secret.fill('hunter2-example');
  await secret.press('Enter');
  await expect(secret).toHaveAttribute('placeholder', 'Stored in the keychain');
  await expect(secret).toHaveValue('');
  await page.keyboard.press('Escape');

  // statusBar: an item at the sidebar's foot that runs its command.
  await statusItem(page).click();
  await expect(toast(page)).toContainText(
    /\d+ issues? assigned to you · 0 stale/,
  );

  // issue.menu, with Ask before writing: Cancel changes nothing.
  await show(page, 'myWork');
  await answerDialogs(app, [[1, false]]);
  await followUp(page, 'NW-220');
  await expect(toast(page)).toContainText('didn’t allow Issue Tools');
  expect(await asked(app)).toBe(1);
  await expect(badge(page, 'NW-220')).toHaveCount(0);

  // Allowed: the label goes on, and its row's badge (list.rowBadge) says so.
  await answerDialogs(app, [[0, false]]);
  await followUp(page, 'NW-118');
  await expect(toast(page)).toContainText('Added follow-up to 1 issue');
  await expect(badge(page, 'NW-118')).toHaveText('Follow up');

  // selection.menu: one question for both, and "Don't ask again".
  await answerDialogs(app, [[0, true]]);
  await issueRow(page, 'NW-204').click();
  await issueRow(page, 'NW-209').click({ modifiers: ['ControlOrMeta'] });
  await issueRow(page, 'NW-204').click({ button: 'right' });
  await expect(page.getByText('2 selected')).toBeVisible();
  await pick(page, 'add-follow-up-label');
  await expect(toast(page)).toContainText('Added follow-up to 2 issues');
  expect(await asked(app)).toBe(1);
  await expect(badge(page, 'NW-204')).toHaveText('Follow up');
  await expect(badge(page, 'NW-209')).toHaveText('Follow up');
  await page.keyboard.press('Escape');

  // Not asked again (a question would be answered Cancel).
  await answerDialogs(app, []);
  await followUp(page, 'NW-220');
  await expect(toast(page)).toContainText('Added follow-up to 1 issue');
  expect(await asked(app)).toBe(0);

  // copy.transform: Copy as ▸ Markdown list.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await page.getByTestId('menu-item-copy-as').hover();
  await pick(page, 'markdown-list');
  await expect
    .poll(() => app.evaluate(({ clipboard }) => clipboard.readText()))
    .toMatch(/^- \[NW-118\] \S.+$/);

  // ⌘K: its rows under a section of its own, with the selection's issue.
  await issueRow(page, 'NW-118').click();
  await palette(page, 'Count My Open Issues');
  const paletteRow = page.locator(
    '[data-item-id="palette:plugin:issue-tools.openCount"]',
  );
  await expect(paletteRow).toBeVisible();
  await expect(page.getByTestId('command-palette')).toContainText(
    'Issue Tools',
  );
  await paletteRow.click();
  await expect(toast(page)).toContainText('assigned to you');

  // issue.rail: its section on the issue's rail, the secret read in main.
  await openIssue(page, 'NW-118');
  await expect(railSection(page)).toContainText('Open for');
  await expect(
    railSection(page).locator(
      '[data-testid="plugin-section-field"][data-label="Secret"]',
    ),
  ).toContainText('Stored');
  await expect(page.locator('body')).not.toContainText('hunter2-example');

  // Turned off: none of it is drawn or offered.
  await setAccess(page, 'off', 'issue-tools');
  await openPluginSettings(page);
  await expect(
    page.locator(`[data-testid="plugin-setting"]${issueTools}`),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(statusItem(page)).toHaveCount(0);
  await openIssue(page, 'NW-118');
  await expect(railSection(page)).toHaveCount(0);
  await show(page, 'myWork');
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(page.locator('[data-testid="plugin-badge"]')).toHaveCount(0);
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await expect(page.getByTestId('menu-item-add-follow-up-label')).toHaveCount(
    0,
  );
  await expect(page.getByTestId('menu-item-copy-as')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await press(page, 'Mod+K');
  await page.getByTestId('command-palette-input').fill('Count My Open');
  await expect(paletteRow).toHaveCount(0);
});

test('Issue Tools fills a Today section from its command (today.section)', async ({
  page,
}) => {
  await ready(page);
  await setAccess(page, 'read', 'issue-tools');
  const section = await page.evaluate(() =>
    (
      window as unknown as {
        relay: {
          commands: { run(id: string, params: unknown): Promise<unknown> };
        };
      }
    ).relay.commands.run('plugins.run', {
      command: 'issue-tools.today',
      context: { date: '2026-11-06' },
    }),
  );
  // The demo's issues all changed today: none stale.
  expect(section).toEqual({
    fields: [],
    rows: [],
    empty: 'Nothing assigned to you has gone stale.',
  });
});

// Forms, views and toasts with actions (APP-48): Issue Tools' Follow-ups
// view, its Follow up… form, and its toasts' Remove.

const viewRow = (page: Page, id: string) =>
  page.locator(`[data-testid="plugin-view-row"][data-row-id="${id}"]`);
const formField = (page: Page, key: string) =>
  page.locator(`[data-testid="plugin-form-field"][data-field-id="${key}"]`);
const formError = (page: Page, key: string) =>
  page.locator(
    `[data-testid="plugin-form-field-error"][data-field-id="${key}"]`,
  );

test('Issue Tools’ view lists rows that work like My work’s, from the sidebar, ⌘K and nav.open', async ({
  app,
  page,
}) => {
  await ready(page);
  const nav = page.locator(
    '[data-testid="sidebar-nav"][data-nav-id="plugin:issue-tools.followUps"]',
  );
  await expect(nav).toHaveCount(0);
  await setAccess(page, 'read-write', 'issue-tools');
  await answerDialogs(app, [[0, true]]);

  // The sidebar lists it after the app's pages; its page draws its rows.
  await openPluginView(page, 'issue-tools.followUps');
  await expect(page.getByTestId('issues-view-header')).toContainText(
    'Follow-ups',
  );
  // An issue the app holds is My work's row; a project is a plain row.
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(viewRow(page, 'project-NW')).toContainText('open');

  // The right panel follows the cursor; ⌥T runs the row's action, its
  // toast offers Remove.
  await issueRow(page, 'NW-118').click();
  await expect(page.getByTestId('plugin-detail')).toContainText('NW-118');
  await expect(page.getByTestId('key-hints')).toContainText('Follow up…');
  await press(page, 'Alt+T');
  await expect(toast(page)).toContainText('Added follow-up to 1 issue');
  // The view reads again: NW-118 now has the plugin's Follow up pill.
  await expect(
    issueRow(page, 'NW-118').locator(
      '[data-testid="plugin-badge"][data-command="issue-tools.followUps"]',
    ),
  ).toHaveText('Follow up');
  await page.getByTestId('toast-action').click();
  await expect(toast(page)).toContainText('Removed follow-up from 1 issue');

  // The issue row's menu is every issue's, with the plugin's rows in it.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await expect(page.getByTestId('menu-item-peek')).toBeVisible();
  await expect(page.getByTestId('menu-item-follow-up')).toBeVisible();
  await page.keyboard.press('Escape');

  // A plain row: its detail in the panel, its actions in its menu and on ↵.
  await viewRow(page, 'project-NW').click();
  await expect(page.getByTestId('plugin-detail-title')).toHaveText('NW');
  await viewRow(page, 'project-NW').click({ button: 'right' });
  await pick(page, 'count-open-issues');
  await expect(toast(page)).toContainText(/^NW: \d+ issues? assigned to you/);
  await viewRow(page, 'project-NW').click();
  await press(page, 'Enter');
  await expect(toast(page)).toContainText(/^NW: /);

  // Search filters the rows as typed; nothing found says so.
  const search = page.getByTestId('plugin-view-search');
  await search.fill('zzz-nothing');
  await expect(page.getByText('Nothing matches')).toBeVisible();
  await search.fill('NW-118');
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(viewRow(page, 'project-NW')).toHaveCount(0);
  await search.fill('');

  // Its filter runs the command again with the choice.
  await page
    .locator('[data-testid="settings-select"][data-label="Issues"]')
    .click();
  await pick(page, 'i-m-involved-in');
  await expect(
    page.locator('[data-testid="settings-select"][data-label="Issues"]'),
  ).toContainText('I’m involved in');
  await expect(issueRow(page, 'NW-118')).toBeVisible();

  // ⌘K and nav.open reach it too.
  await show(page, 'myWork');
  await palette(page, 'Follow-ups');
  await page
    .locator('[data-item-id="palette:plugin:plugin:issue-tools.followUps"]')
    .click();
  await expect(page.getByTestId('plugin-view-bar')).toBeVisible();
  await show(page, 'myWork');
  await page.evaluate(() =>
    (
      window as unknown as {
        relay: {
          commands: { run(id: string, params: unknown): Promise<unknown> };
        };
      }
    ).relay.commands.run('nav.open', { page: 'plugin:issue-tools.followUps' }),
  );
  await expect(page.getByTestId('plugin-view-bar')).toBeVisible();

  // Off: gone from the sidebar, and its page says so.
  await setAccess(page, 'off', 'issue-tools');
  await expect(nav).toHaveCount(0);
  await expect(page.getByText('Issue Tools is off')).toBeVisible();
});

test('Issue Tools’ Follow up… form round-trips: Relay’s checks, the plugin’s, then the change', async ({
  app,
  page,
}) => {
  await ready(page);
  await setAccess(page, 'read-write', 'issue-tools');
  await answerDialogs(app, [[0, true]]);
  await show(page, 'myWork');

  // From the issue's menu: the plugin asks, Relay draws the dialog.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  await pick(page, 'follow-up');
  const form = page.getByTestId('plugin-form');
  await expect(form).toContainText('Follow up on NW-118');
  await expect(form).toContainText('Issue Tools');
  for (const key of ['kind', 'note', 'due', 'related', 'handTo', 'label'])
    await expect(formField(page, key)).toBeVisible();

  // Relay's own check: a required field left empty never reaches the plugin.
  await page.getByTestId('plugin-form-submit').click();
  await expect(formError(page, 'note')).toContainText('required');

  // The plugin's check: a past due day comes back as its error, the note kept.
  await formField(page, 'note').fill('Is the copy final?');
  await formField(page, 'due').fill('2020-01-01');
  await page.getByTestId('plugin-form-submit').click();
  await expect(formError(page, 'due')).toHaveText('Pick today or a later day.');
  await expect(formField(page, 'note')).toHaveValue('Is the copy final?');

  // A choice and an issue from the app's pickers.
  await page
    .locator('[data-testid="settings-select"][data-label="Kind"]')
    .click();
  await pick(page, 'review');
  await page
    .locator('[data-testid="settings-select"][data-label="Related issue"]')
    .click();
  await page
    .locator('[data-testid^="menu-item-"]:not([data-testid$="-label"])')
    .first()
    .click();
  await expect(
    page.locator('[data-testid="settings-select"][data-label="Related issue"]'),
  ).toContainText(/[A-Z]+-\d+/);

  // Fixed: it goes, and the plugin says so.
  await formField(page, 'due').fill('2099-01-01');
  await page.getByTestId('plugin-form-submit').click();
  await expect(form).toHaveCount(0);
  await expect(toast(page)).toContainText('Following up on NW-118');
  await expect(
    issueRow(page, 'NW-118').locator(
      '[data-testid="plugin-badge"][data-command="issue-tools.badges"]',
    ),
  ).toHaveText('Follow up');

  // From a caller with no window, the asks come back to answer.
  const asked = await page.evaluate(() =>
    (
      window as unknown as {
        relay: {
          commands: { run(id: string, params: unknown): Promise<unknown> };
        };
      }
    ).relay.commands.run('plugins.run', {
      command: 'issue-tools.followUpWith',
      context: { keys: ['NW-121'] },
      answers: { note: '', due: '' },
    }),
  );
  expect(asked).toMatchObject({
    asks: { errors: { note: 'Say what’s needed.' } },
  });
  // Escape closes the dialog that window's run opened.
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
});
