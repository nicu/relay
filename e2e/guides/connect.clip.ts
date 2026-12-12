// Theo's connections (docs/plans/docs-tutorials.md › Personas): Claude Code
// let in through Relay's MCP server, one access level for every AI app and
// a change it waits to approve, a plugin turned on for a work report, and
// what the browser extension caught. Turning something on that widens
// access asks in main's dialog first: approved as the user would
// (approveNextDialog). The clips of website/guide/automation-tutorial.mdx;
// one test per clip.

import type { Page } from '@playwright/test';
import {
  approveNextDialog,
  comment,
  mcpRequest,
  openIssue,
  press,
  ready,
  run,
  show,
  sidebarStatus,
} from '../helpers';
import { expect, test } from './clips';

const section = (page: Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);
const settingRow = (page: Page, id: string) =>
  page.locator(`[data-setting-row="${id}"]`).first();

// From My work: let Claude Code use Relay.
test('the MCP server, and Claude Code added', async ({ page, app, clip }) => {
  await ready(page);
  // Not the default port: the Relay you use may be serving it.
  await run(page, 'settings.set', { key: 'mcpPort', value: 47899 });
  await show(page, 'myWork');
  await clip.record('connect/mcp-server', async () => {
    await clip.caption(
      'You work in Claude Code, Anthropic’s coding agent. Could Claude Code see your Jira issues?',
    );
    await clip.keys('Mod+,');
    await clip.click(section(page, 'access'));
    const server = page.getByTestId('mcp-server-switch');
    await expect(server).toBeVisible();
    await clip.caption(
      'In Settings, the Access section decides which AI apps may use Relay. Press ⌘, for Settings.',
      { flash: section(page, 'access') },
    );
    await clip.spotlight(server);
    await clip.caption(
      'The MCP server lets AI apps like Claude read and change your Jira data through Relay.',
    );
    await clip.caption(
      'The MCP server runs on this computer only, and stays off until you turn it on.',
    );
    await clip.spotlight(null);
    await approveNextDialog(app);
    await clip.click(server.getByTestId('mcp-server-switch-on'));
    await expect(server.getByTestId('mcp-server-switch-on')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await clip.caption(
      'The MCP server is on. Next, add Claude Code as a client, an app allowed to connect.',
      { flash: page.getByTestId('settings-list-add') },
    );
    await clip.click(page.getByTestId('settings-list-add'));
    await clip.click(page.getByTestId('menu-item-claude-code'));
    // Its name is a field to rename it in, so it's no text to filter by:
    // its menu's button carries it.
    const client = page.getByTestId('settings-list-item').filter({
      has: page.getByRole('button', { name: 'Claude Code: more' }),
    });
    await expect(client).toBeVisible();
    await clip.spotlight(client);
    await clip.caption(
      'Claude Code is on the list, and its setup is copied for you.',
    );
    await clip.caption(
      'Paste that setup into Claude Code once, and you’re done.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Claude Code can now read your Jira issues through Relay.',
    );
  });
});

// Claude Code may write, but each change waits for Theo's OK.
test('one access level, and a change to approve', async ({
  page,
  app,
  clip,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+,');
  await section(page, 'access').click();
  const level = page.locator(
    '[data-testid="access-level"][data-access-row="assistants"]',
  );
  await expect(level).toBeVisible();
  await clip.record('connect/access', async () => {
    await clip.caption(
      'You want AI apps like Claude Code to help in Jira, but change only what you approve.',
    );
    await clip.caption(
      'In Settings, the Access section decides what AI apps connected to Relay may do.',
      { flash: section(page, 'access') },
    );
    await clip.spotlight(settingRow(page, 'access.level'));
    await clip.caption(
      'One access level covers every AI app: Off, Read, or Read & write.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Choose Read & write, so AI apps may change issues too.',
      {
        flash: level.getByTestId('access-level-read-write'),
      },
    );
    await approveNextDialog(app);
    await clip.click(level.getByTestId('access-level-read-write'));
    await expect(level.getByTestId('access-level-read-write')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await clip.spotlight(settingRow(page, 'access.askBeforeChanges'));
    await clip.caption(
      'Ask before changes is on, so each change an AI app makes waits for your OK.',
    );
    await clip.spotlight(null);
    await clip.click(page.getByTestId('settings-back'));
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
    // Claude Code comments on NW-118 through Relay's tools.
    await mcpRequest(page, {
      id: 'guide-request',
      key: 'NW-118',
      body: 'Unknown codes show the row in red.',
    });
    const dialog = page.getByTestId('mcp-request-dialog');
    await expect(dialog).toBeVisible();
    await clip.spotlight(dialog);
    await clip.caption(
      'Claude Code wants to comment on issue NW-118, so Relay shows you the comment first.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'If the comment looks right, approve it. Press ↵ to approve.',
    );
    await clip.keys('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(sidebarStatus(page).getByTestId('review-status')).toHaveCount(
      0,
    );
    const posted = comment(page, 'Unknown codes show the row in red.');
    await expect(posted).toBeVisible();
    await clip.spotlight(posted);
    await clip.caption(
      'The comment is now on NW-118. Press ⌘Z if you want to take it back.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Your AI apps help in Jira, and never behind your back.',
    );
  });
});

// A report of the month's hours, from a plugin turned on for it.
test('a plugin, turned on', async ({ page, app, clip }) => {
  await ready(page);
  await show(page, 'timesheet');
  const exportMenu = page.getByTestId('week-header-export');
  await expect(exportMenu).toHaveCount(0);
  await clip.record('connect/plugins', async () => {
    await clip.caption(
      'You’re on the Timesheet, and a client wants this month’s hours, issue by issue.',
      {
        flash: page.locator(
          '[data-testid="sidebar-nav"][data-nav-id="timesheet"]',
        ),
      },
    );
    await clip.keys('Mod+,');
    await clip.click(section(page, 'plugins'));
    const invoice = page.locator(
      '[data-testid="plugin-switch"][data-plugin="invoice"]',
    );
    await expect(invoice).toBeVisible();
    await clip.caption(
      'In Settings, Plugins add extra features to Relay. Press ⌘, for Settings.',
      { flash: section(page, 'plugins') },
    );
    await clip.caption('Each plugin stays off until you turn it on.');
    await clip.spotlight(invoice);
    await clip.caption(
      'The Invoice plugin makes PDFs, an invoice or a work report, from your logged hours.',
    );
    await clip.spotlight(null);
    await approveNextDialog(app);
    await clip.click(invoice.getByTestId('plugin-switch-on'));
    await expect(invoice.getByTestId('plugin-switch-on')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await clip.caption(
      'Invoice is on. It may only read your logged hours, never change them.',
    );
    await clip.click(page.getByTestId('settings-back'));
    await clip.keys('g');
    await clip.keys('t');
    await expect(exportMenu).toBeVisible();
    await clip.spotlight(exportMenu);
    await clip.caption(
      'Back on the Timesheet, the plugin added a new Export menu. Press G, then T, for the Timesheet.',
    );
    await clip.spotlight(null);
    await clip.click(exportMenu);
    const makeInvoice = page.getByTestId('menu-item-make-invoice');
    const makeReport = page.getByTestId('menu-item-make-work-report');
    await expect(makeReport).toBeVisible();
    await clip.spotlight(makeInvoice);
    await clip.caption(
      'Make invoice builds an invoice, once you’ve filled in the plugin’s settings.',
    );
    await clip.spotlight(makeReport);
    await clip.caption(
      'Make work report lists the month’s time spent on each issue.',
    );
    await clip.spotlight(null);
    await clip.click(makeReport);
    const viewer = page.getByTestId('export-viewer');
    await expect(viewer.locator('img').first()).toBeVisible();
    await clip.spotlight(viewer.locator('img').first());
    await clip.caption(
      'The report opens as a PDF inside Relay, with the issues that took longest first.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'The client’s report in a minute, from a plugin that only reads your data.',
    );
  });
});

// Claude Code tested booking in the browser, and it broke: what did it see?
test('captures from the browser', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('connect/captures', async () => {
    await clip.caption(
      'Claude Code tested a booking page in your browser, and the booking failed.',
    );
    await clip.caption('What did Claude Code see go wrong?');
    await clip.keys('Mod+K');
    await clip.type('Captures');
    await clip.keys('Enter');
    await expect(page.getByTestId('list-page-header-heading')).toHaveText(
      'Captures',
    );
    await clip.caption(
      'Relay’s Chrome extension keeps what it recorded in the browser on the Captures page.',
    );
    await clip.caption(
      'To open the Captures page, press ⌘K and type Captures.',
    );
    const row = (kind: string) =>
      page
        .locator(`[data-testid="capture-row"][data-kind="${kind}"]`)
        .filter({ hasText: 'Harbor Hotel' });
    await clip.caption('Open the recording of the booking page.', {
      flash: row('recording'),
    });
    await clip.click(row('recording'));
    const detail = page.getByTestId('capture-detail');
    await expect(detail).toContainText(
      'POST http://localhost:3000/api/book → 500',
    );
    const failed = detail
      .getByText('POST http://localhost:3000/api/book → 500')
      .first();
    await clip.spotlight(failed);
    await clip.caption(
      'The recording shows the booking request failed, with a server error, 500.',
    );
    const error = detail
      .getByText('TypeError: booking.total is undefined')
      .first();
    await clip.spotlight(error);
    await clip.caption(
      'The error behind the failure comes from the page’s console, the browser’s own log.',
    );
    await clip.spotlight(null);
    await clip.click(row('recording'), { button: 'right' });
    const attach = page.getByTestId('menu-item-captures-attach-selected');
    await expect(attach).toBeVisible();
    await clip.spotlight(attach);
    await clip.caption(
      'Attach the recording to an issue, so whoever fixes the bug sees it all.',
    );
    await clip.spotlight(null);
    await clip.keys('Escape');
    await clip.caption(
      'What broke and why, without reproducing the bug yourself.',
    );
  });
});
