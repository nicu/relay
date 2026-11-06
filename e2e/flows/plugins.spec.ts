import type { ElectronApplication, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test } from '../app';
import {
  issueRow,
  openIssue,
  palette,
  pick,
  press,
  ready,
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

async function openPluginSettings(page: Page) {
  await palette(page, 'Settings › Plugins');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Settings › Plugins' })
    .first()
    .click();
}

async function setAccess(
  page: Page,
  access: 'off' | 'read' | 'read-write',
  plugin = 'worklogs-csv',
) {
  await openPluginSettings(page);
  const row = page.locator(
    `[data-testid="plugin-row"][data-plugin="${plugin}"]`,
  );
  await row.getByTestId(`plugin-row-access-${access}`).click();
  await expect(row.getByTestId(`plugin-row-access-${access}`)).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.keyboard.press('Escape');
}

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
