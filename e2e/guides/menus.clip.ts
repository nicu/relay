// Alex's keyboard day, part two (docs/plans/docs-tutorials.md › Personas):
// Alex wants every action two keys away. ⌘K runs anything, every menu finds
// as you type, a field from the keyboard alone, checklist menus, commands
// only, quick actions and a shortcut of one's own. The clips of
// website/guide/menus-tutorial.mdx, one test each. The demo
// (src/main/demo/seed.ts): Alex's NW-118 (Price list error states) is in
// progress; NW-220 is the 4.2 release checklist.

import type { Page } from '@playwright/test';
import {
  issueRow,
  openEpic,
  paletteIssue,
  press,
  ready,
  show,
} from '../helpers';
import { expect, test } from './clips';

const toast = (page: Page) => page.getByTestId('toast-message').first();

test('⌘K: run anything, on what you picked', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('menus/palette', async () => {
    await clip.caption(
      'Your issue NW-118 is ready for review. Let’s move it there from the keyboard.',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption('First, click the issue in My work to select it.');
    await clip.click(issueRow(page, 'NW-118'));
    await clip.caption(
      'Then press ⌘K to open the command palette, a search box for every action.',
    );
    await clip.keys('Mod+K');
    await expect(page.getByTestId('command-palette-chip')).toContainText(
      'NW-118',
    );
    await clip.spotlight(page.getByTestId('command-palette-chip'));
    await clip.caption(
      'The chip at the top names the selected issue: the commands will act on NW-118.',
    );
    await clip.spotlight(null);
    await clip.type('status');
    const status = page.locator(
      '[data-testid="palette-item"][data-item-id$="issues.changeStatus"]',
    );
    await expect(status).toBeVisible();
    await clip.spotlight(status);
    await clip.caption('Typing “status” finds the Change status command.');
    await clip.caption(
      'Its keyboard shortcut sits beside it, so you can learn it for next time.',
    );
    await clip.spotlight(null);
    await clip.click(status);
    await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
    await clip.caption(
      'A list of statuses opens. Type “rev” and press ↵ to pick In Review.',
      { flash: page.getByTestId('menu-item-in-review') },
    );
    await clip.type('rev');
    await clip.keys('Enter');
    await expect(toast(page)).toHaveText('Moved NW-118 to In Review');
    await clip.spotlight(issueRow(page, 'NW-118'));
    await clip.caption('NW-118 is in review now, and your list shows it.');
    await clip.spotlight(null);
    await clip.caption(
      'Every action is a few keys away in the command palette. Press ⌘Z if you slip.',
    );
  });
});

test('type in any menu', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('menus/type-to-find', async () => {
    await clip.caption(
      'Your issue NW-118 is ready for review. Where is that option in its menu?',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption('Right-click the issue to open its menu.');
    await clip.click(issueRow(page, 'NW-118'), { button: 'right' });
    await expect(page.getByTestId('menu-nw-118')).toBeVisible();
    await clip.spotlight(page.getByTestId('menu-nw-118'));
    await clip.caption(
      'This is the same issue menu you get wherever an issue appears in Relay.',
    );
    await clip.beat();
    await clip.caption(
      'No need to open submenus. Just type “review”: the search looks inside them too.',
    );
    await clip.type('review');
    await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
    await clip.spotlight(page.getByTestId('menu-item-in-review'));
    await clip.caption(
      'In Review turns up from inside the Status submenu, without opening it.',
    );
    await clip.caption('Press ↵ to pick it.');
    await clip.spotlight(null);
    await clip.keys('Enter');
    await expect(toast(page)).toHaveText('Moved NW-118 to In Review');
    await clip.caption('NW-118 has moved to In Review.', {
      flash: issueRow(page, 'NW-118'),
    });
    await clip.caption(
      'No hunting through submenus: open any menu and type what you want.',
    );
  });
});

test('a field from the keyboard alone', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-118').click();
  await clip.record('menus/keyboard-fields', async () => {
    await clip.caption(
      'NW-118 is ready for Tom Becker to review. Let’s hand it over without the mouse.',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption(
      'With the issue selected, press S to change its status.',
    );
    await clip.keys('S');
    await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
    await clip.caption('Type “rev” and press ↵ to pick In Review.', {
      flash: page.getByTestId('menu-item-in-review'),
    });
    await clip.type('rev');
    await clip.keys('Enter');
    await expect(toast(page)).toHaveText('Moved NW-118 to In Review');
    await clip.beat();
    await clip.caption('Next, press A to change who the issue is assigned to.');
    await clip.keys('A');
    await expect(
      page.getByTestId('menu-assign-nw-118-to-search'),
    ).toBeFocused();
    await clip.caption('Type “tom” and press ↵ to pick Tom Becker.');
    await clip.type('tom');
    await expect(page.getByTestId('menu-item-tom-becker')).toBeVisible();
    await clip.flash(page.getByTestId('menu-item-tom-becker'));
    await clip.keys('Enter');
    const assigned = page
      .getByTestId('toast-message')
      .filter({ hasText: 'Tom Becker' });
    await expect(assigned).toBeVisible();
    await clip.spotlight(assigned);
    await clip.caption(
      'NW-118 is now in review and assigned to Tom, so it leaves your My work list.',
    );
    await clip.caption(
      'Each change is its own step, so ⌘Z undoes them one at a time.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Two fields changed, and your hands never left the keyboard.',
    );
  });
});

test('checklist menus stay open', async ({ page, clip }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();
  await expect(page.getByTestId('board-column-title').first()).toBeVisible();
  await clip.record('menus/checklist', async () => {
    await clip.caption(
      'This board shows the Supplier portal epic’s issues, one column per status.',
      { flash: await page.getByTestId('board-column-title').all() },
    );
    await clip.caption('You’d like to hide the In Review column for now.', {
      flash: page
        .getByTestId('board-column-title')
        .filter({ hasText: 'In Review' }),
    });
    await clip.caption('Open the View menu, then point at Columns.');
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.point(page.getByTestId('menu-item-columns'));
    const inReview = page.getByTestId('menu-item-in-review');
    await expect(inReview).toHaveAttribute('aria-checked', 'true');
    await clip.caption(
      'Columns is a checklist: each box shows or hides one column of the board.',
    );
    await clip.caption('Untick the box beside In Review.', {
      flash: page.getByTestId('menu-item-in-review-toggle'),
    });
    await clip.click(page.getByTestId('menu-item-in-review-toggle'));
    await expect(inReview).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('board-column-title')).toHaveText([
      'To Do',
      'In Progress',
      'Done',
    ]);
    await clip.caption('The In Review column disappears from the board.');
    await clip.spotlight(inReview);
    await clip.caption(
      'The menu stays open, so you can tick or untick another box straight away.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Clicking an option’s name instead of its box picks it and closes the menu.',
    );
    await clip.keys('Escape');
    await clip.keys('Escape');
    await expect(page.getByTestId('board-column-title')).toHaveText([
      'To Do',
      'In Progress',
      'Done',
    ]);
    await clip.caption(
      'Change several columns in one go, without reopening the menu each time.',
    );
  });
});

test('> for commands only', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('menus/commands-only', async () => {
    await clip.caption(
      'You’d like to open the Releases page, using only the keyboard.',
    );
    await clip.caption(
      'Press ⌘K for the command palette, which finds commands and issues alike.',
    );
    await clip.keys('Mod+K');
    await clip.type('release');
    await expect(paletteIssue(page, 'NW-220')).toBeVisible();
    await clip.spotlight(paletteIssue(page, 'NW-220'));
    await clip.caption(
      'Typing “release” also finds issues, like NW-220, the release checklist.',
    );
    await clip.spotlight(null);
    await page.getByTestId('command-palette-input').fill('');
    await clip.caption(
      'To list only commands, start what you type with the > sign.',
      { flash: page.getByTestId('command-palette-input') },
    );
    await clip.type('>release');
    const releases = page.locator(
      '[data-testid="palette-item"][data-item-id="palette:nav.releases"]',
    );
    await expect(releases).toBeVisible();
    await expect(paletteIssue(page, 'NW-220')).toHaveCount(0);
    await clip.spotlight(releases);
    await clip.caption(
      'Now the Releases command is listed, with no issues in the way.',
    );
    // ↵ runs the first row: Releases, not Turn off Releases.
    await expect(page.getByTestId('palette-item').first()).toHaveAttribute(
      'data-item-id',
      'palette:nav.releases',
    );
    await clip.caption('Press ↵ to run it.');
    await clip.spotlight(null);
    await clip.keys('Enter');
    await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
    await clip.caption(
      'When you know you want a command, start with > and skip the issues.',
    );
  });
});

test('quick actions of your own', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('menus/quick-actions', async () => {
    await clip.caption(
      'Every issue’s menu offers quick actions: jobs Relay’s AI Assistant can do on it.',
    );
    await clip.caption(
      'Release notes and testing instructions are two of them. Keep only the ones you use.',
    );
    await clip.caption(
      'Open the command palette with ⌘K, type “>Edit quick actions” and press ↵.',
    );
    await clip.keys('Mod+K');
    await clip.type('>Edit quick actions');
    await clip.keys('Enter');
    const dialog = page.getByTestId('quick-actions-dialog');
    await expect(dialog.getByTestId('settings-quick-actions')).toBeVisible();
    await clip.spotlight(dialog.getByTestId('settings-quick-actions'));
    await clip.caption(
      'This list holds every quick action an issue can offer, in the order they appear.',
    );
    await clip.spotlight(null);
    const first = dialog.getByTestId('quick-action').first();
    await clip.caption(
      'Untick one you never use. You can also drag them into a new order.',
      { flash: first },
    );
    await clip.click(first.locator('label'));
    await clip.beat();
    await clip.caption('Click Done to keep your choice.', {
      flash: dialog.getByTestId('edit-dialog-done'),
    });
    await clip.click(dialog.getByTestId('edit-dialog-done'));
    await expect(dialog).toHaveCount(0);
    await clip.caption(
      'From now on, every issue’s menu offers just the quick actions you picked.',
    );
  });
});

test('a shortcut of your own', async ({ page, clip }) => {
  await ready(page);
  await press(page, 'Mod+,');
  await page
    .locator('[data-testid="settings-nav-item"][data-section-id="keyboard"]')
    .click();
  const search = page.getByRole('textbox', { name: 'Search shortcuts' });
  await expect(search).toBeVisible();
  await clip.record('menus/rebind', async () => {
    await clip.caption(
      'Showing or hiding the sidebar, the list of pages on the left, takes ⌘\\.',
    );
    await clip.caption('That’s awkward to reach. Let’s give it ⇧⌘Y instead.');
    await clip.caption(
      'Relay’s settings, under Keyboard, list every shortcut, and you can search them by name.',
      { flash: search },
    );
    await clip.click(search);
    await clip.type('sidebar');
    const row = page.locator(
      '[data-testid="shortcut-row"][data-command-id="view.toggleSidebar"]',
    );
    await expect(row).toBeVisible();
    await clip.spotlight(row);
    await clip.caption('Here’s Show or hide sidebar, set to ⌘\\ today.');
    await clip.spotlight(null);
    await clip.caption('Click its keys, then press the new combination.', {
      flash: row.getByTestId('shortcut-row-keys'),
    });
    await clip.click(row.getByTestId('shortcut-row-keys'));
    await clip.keys('Mod+Shift+Y');
    await expect(row.getByTestId('shortcut-row-reset')).toBeVisible();
    await clip.spotlight(row);
    await clip.caption(
      'The command now reads ⇧⌘Y, and it’s saved straight away.',
    );
    await clip.spotlight(row.getByTestId('shortcut-row-reset'));
    await clip.caption(
      'The Reset button beside it brings back the original shortcut whenever you like.',
    );
    await clip.spotlight(null);
    await clip.caption('Any command can have the keys that suit your hands.');
  });
});
