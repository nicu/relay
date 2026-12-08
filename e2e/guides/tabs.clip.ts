// Alex's keyboard day, part one (docs/plans/docs-tutorials.md › Personas):
// Alex follows several threads at once and never reaches for the mouse.
// Tabs with their own Back and Forward, pinned ones, closing and bringing
// back, Recently viewed, and the sidebar's G keys. The clips of
// website/guide/tabs-tutorial.mdx, one test each (e2e/flows/tabs.spec.ts has
// the same flows checked). The demo (src/main/demo/seed.ts): Alex's NW-118
// is due today, NW-220 is the 4.2 release checklist.

import type { Page } from '@playwright/test';
import {
  issueRow,
  modKey,
  openEpic,
  openIssue,
  press,
  ready,
  show,
  shownTab,
  stripTab,
} from '../helpers';
import { expect, test } from './clips';

const tabs = (page: Page) => page.getByTestId('strip-tab');
const strip = (page: Page) => page.getByTestId('tab-strip');
/** A page's row in the sidebar. */
const nav = (page: Page, id: string) =>
  page.locator(`[data-testid="sidebar-nav"][data-nav-id="${id}"]`);

test('open in a new tab, and walk the tabs', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('tabs/open', async () => {
    await clip.caption(
      'You’re in My work, the list of your open issues, and want to read NW-121.',
      { flash: issueRow(page, 'NW-121') },
    );
    await clip.caption(
      'Like a web browser, Relay can keep several pages open at once, each in a tab.',
      { flash: strip(page), label: 'Tabs' },
    );
    await clip.caption(
      'Hold ⌘ and click the issue’s key to open it in a new tab.',
      { flash: issueRow(page, 'NW-121').getByTestId('issue-row-key') },
    );
    await clip.click(issueRow(page, 'NW-121').getByTestId('issue-row-key'), {
      modifiers: [await modKey(page)],
    });
    await expect(tabs(page)).toHaveCount(2);
    await expect(shownTab(page)).toContainText('NW-121');
    await clip.beat();
    await clip.spotlight(strip(page));
    await clip.caption(
      'NW-121 now has a tab of its own, at the top of the window.',
      {
        flash: shownTab(page),
      },
    );
    await clip.caption(
      'My work waits in the first tab, exactly where you left it.',
      { flash: tabs(page).first(), label: 'My work' },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press ⌘T to open an empty tab, ready for the next thing you look into.',
    );
    await clip.keys('Mod+T');
    await expect(tabs(page)).toHaveCount(3);
    await clip.beat();
    await clip.caption('You can also step between tabs from the keyboard.');
    await clip.caption(
      'Press ⇧⌘[ for the tab on the left, and ⇧⌘] for the one on the right.',
    );
    await clip.keys('Mod+Shift+[');
    await expect(shownTab(page)).toContainText('NW-121');
    await clip.keys('Mod+Shift+[');
    await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
    await clip.keys('Mod+Shift+]');
    await expect(shownTab(page)).toContainText('NW-121');
    await clip.caption(
      'Everything you’re following keeps its own tab, and switching takes one shortcut.',
    );
  });
});

test('each tab its own back and forward', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('tabs/back-forward', async () => {
    await clip.caption(
      'From My work, your list of open issues, you want a quick look at NW-118.',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption(
      'Double-click the issue to open it in the tab you’re in.',
    );
    await clip.click(issueRow(page, 'NW-118'), { clickCount: 2 });
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
    await clip.caption('NW-118 now fills this tab, in place of My work.', {
      flash: page.getByTestId('issue-header-key'),
    });
    await clip.caption(
      'Each tab remembers the pages it has shown, like a browser’s Back button.',
    );
    await clip.caption(
      'Press ⌘[ to go back to My work. Only this tab changes; the others stay put.',
    );
    await clip.keys('Mod+[');
    await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
    await clip.beat();
    await clip.caption('Press ⌘] to go forward to NW-118 again.');
    await clip.keys('Mod+]');
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
    await clip.beat();
    await clip.spotlight(page.getByTestId('history-nav-back'));
    await clip.caption(
      'The Back and Forward arrows at the top do the same, and so does a swipe.',
      { flash: page.getByTestId('history-nav-forward') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Each tab keeps its own trail, so a quick look never costs you your place.',
    );
  });
});

test('pin a tab, and find it in ⌘P', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await clip.record('tabs/pin', async () => {
    await clip.caption(
      'The issue NW-118 is due today, so you want its tab within reach all day.',
      { flash: stripTab(page, /NW-118/) },
    );
    await clip.caption(
      'Pinning a tab moves it to the front, and keeps it when you close the others.',
    );
    await clip.caption('Click the issue’s tab to show it.');
    await clip.click(stripTab(page, /NW-118/));
    await clip.caption('Then press ⌥⌘P to pin the tab you’re on.');
    await clip.keys('Mod+Alt+P');
    await expect(page.getByTestId('toast-message').first()).toHaveText(
      'Pinned NW-118',
    );
    await expect(tabs(page).first()).toHaveAttribute('data-pinned', 'true');
    await clip.spotlight(tabs(page).first());
    await clip.caption(
      'The pinned tab now comes first, and shrinks to just its icon.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Pinned issues are easy to find again in Go to issue, the finder ⌘P opens.',
    );
    await clip.keys('Mod+P');
    const pinnedFilter = page.locator(
      '[data-testid="search-pill"][data-pill-id="tabs:pinned"]',
    );
    await clip.caption(
      'Its Pinned filter lists only the issues you’ve pinned.',
      { flash: pinnedFilter, label: 'Pinned' },
    );
    await clip.click(pinnedFilter);
    const pinned = page
      .getByTestId('quick-open')
      .locator('[data-testid="palette-item"][data-item-id*=":NW-"]');
    await expect(pinned).toHaveCount(1);
    await clip.spotlight(pinned);
    await clip.caption(
      'NW-118 is the only one listed, so pressing ↵ would open it straight away.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'What you pin stays at hand all day, and is still there after a restart.',
    );
  });
});

test('close the other tabs, pinned ones stay', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  await press(page, 'Mod+Alt+P');
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await press(page, 'Mod+T');
  await show(page, 'releases');
  await expect(tabs(page)).toHaveCount(3);
  await clip.record('tabs/close-others', async () => {
    await clip.caption(
      'Your tabs are piling up, and all you need now is the Timesheet.',
      { flash: stripTab(page, 'Timesheet') },
    );
    await clip.caption(
      'Every tab has a menu of its own. Right-click the Timesheet tab to open that menu.',
    );
    await clip.click(stripTab(page, 'Timesheet'), { button: 'right' });
    await expect(page.getByTestId('menu-item-tabs-toggle-pin')).toBeVisible();
    await clip.caption(
      'Rather than reading through the menu, type a word: “close” finds the closing options.',
    );
    await clip.type('close');
    await expect(page.getByTestId('menu-item-tabs-close-others')).toBeVisible();
    await clip.caption('Choose Close other tabs to keep just the Timesheet.', {
      flash: page.getByTestId('menu-item-tabs-close-others'),
    });
    await clip.click(page.getByTestId('menu-item-tabs-close-others'));
    await expect(tabs(page)).toHaveCount(2);
    await clip.spotlight(tabs(page).first());
    await clip.caption(
      'The release checklist, NW-220, stays as well, because its tab is pinned.',
    );
    await clip.caption('Closing other tabs never closes the pinned ones.');
    await clip.spotlight(null);
    await clip.caption(
      'Closed one you still needed? Press ⌘Z to undo, and the tabs come back.',
    );
    await clip.keys('Mod+Z');
    await expect(tabs(page)).toHaveCount(3);
    await clip.beat();
    await clip.caption(
      'A tidy row of tabs in one move, and nothing is lost for good.',
    );
  });
});

test('⌘W, then ⇧⌘T brings them back', async ({ page, clip }) => {
  await ready(page);
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await press(page, 'Mod+T');
  await show(page, 'releases');
  await expect(tabs(page)).toHaveCount(3);
  await clip.record('tabs/reopen', async () => {
    await clip.caption(
      'Time to tidy up your tabs. Press ⌘W to close the one you’re looking at.',
      { flash: shownTab(page) },
    );
    await clip.keys('Mod+W');
    await clip.keys('Mod+W');
    await expect(tabs(page)).toHaveCount(1);
    await clip.caption(
      'Oops, that was one tab too many. You still needed the Timesheet.',
    );
    await clip.caption('Press ⇧⌘T to reopen the last tab you closed.');
    await clip.keys('Mod+Shift+T');
    await expect(tabs(page)).toHaveCount(2);
    await clip.beat();
    await clip.caption(
      'Press ⇧⌘T once more for the tab closed before that, as often as you like.',
    );
    await clip.keys('Mod+Shift+T');
    await expect(tabs(page)).toHaveCount(3);
    await expect(stripTab(page, 'Timesheet')).toHaveCount(1);
    await clip.spotlight(strip(page));
    await clip.caption(
      'Both tabs are back where they were, each with its own Back and Forward.',
      { flash: stripTab(page, 'Timesheet') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Close tabs freely: any of them is one shortcut away from coming back.',
    );
  });
});

test('drag a tab where you want it', async ({ page, clip }) => {
  await ready(page);
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await clip.record('tabs/reorder', async () => {
    const timesheet = stripTab(page, 'Timesheet');
    await clip.caption(
      'The Timesheet is the page you check first each morning, so put its tab first.',
      { flash: timesheet },
    );
    await clip.flash(stripTab(page, 'Inbox'), {
      label: 'Goes here',
      hold: true,
    });
    await clip.caption(
      'Drag the Timesheet tab to the left, in front of the Inbox tab.',
    );
    await clip.drag(timesheet, stripTab(page, 'Inbox'), {
      at: { x: 4, y: 8 },
    });
    await clip.flash(null);
    await expect(tabs(page).first()).toHaveAttribute('aria-label', 'Timesheet');
    await clip.spotlight(tabs(page).first());
    await clip.caption('The Timesheet tab now leads the row of tabs.');
    await clip.spotlight(null);
    await clip.caption(
      'Relay remembers the order, so your tabs are the same after a restart.',
    );
  });
});

test('Recently viewed', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await show(page, 'timesheet');
  await openEpic(page, 'NW-100');
  await clip.record('tabs/recent', async () => {
    await clip.caption(
      'You had the Timesheet open a moment ago, then moved on. How do you get back?',
    );
    await clip.caption(
      'Relay keeps a Recently viewed list: every page you’ve looked at lately, newest first.',
      {
        flash: page.getByTestId('history-nav-recent'),
        label: 'Recently viewed',
      },
    );
    await clip.caption('Click the clock at the top, or press ⇧⌘H, to open it.');
    await clip.keys('Mod+Shift+H');
    await expect(page.getByTestId('menu-item-timesheet')).toBeVisible();
    await clip.spotlight(page.getByTestId('menu-item-timesheet'));
    await clip.caption('There’s the Timesheet, one page back in the list.');
    await clip.spotlight(null);
    await clip.caption(
      'Type a few letters of its name and press ↵ to go there.',
    );
    await clip.type('time');
    await clip.keys('Enter');
    await expect(page.getByTestId('week-header')).toBeVisible();
    await clip.beat();
    await clip.caption(
      'Nothing is lost when you move on: your recent pages are one list away.',
    );
  });
});

test('G then a letter, / to search', async ({ page, clip }) => {
  await ready(page);
  await clip.record('tabs/sidebar-keys', async () => {
    await clip.caption(
      'You’d like to jump between Relay’s main pages without touching the mouse.',
    );
    await clip.caption(
      'The sidebar on the left lists those pages, and each has a two-key shortcut.',
      { flash: page.getByTestId('sidebar'), label: 'Sidebar' },
    );
    await clip.caption(
      'Press G, then M, for My work: the issues assigned to you.',
      { flash: nav(page, 'my-work') },
    );
    await clip.keys('g');
    await clip.keys('m');
    await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
    await clip.beat();
    await clip.caption(
      'Press G, then T, for the Timesheet, the hours you’ve logged this week.',
      { flash: nav(page, 'timesheet') },
    );
    await clip.keys('g');
    await clip.keys('t');
    await expect(page.getByTestId('week-header')).toBeVisible();
    await clip.beat();
    await clip.caption(
      'Press G, then I, for Inbox, the Jira updates that need you.',
      { flash: nav(page, 'inbox') },
    );
    await clip.keys('g');
    await clip.keys('i');
    await expect(page.getByTestId('inbox-page')).toBeVisible();
    await clip.beat();
    await clip.caption(
      'Press / to open Search, with the cursor ready for you to type.',
    );
    await clip.keys('/');
    await expect(page.getByTestId('search-query')).toBeFocused();
    await clip.beat();
    await clip.caption(
      'Every main page is two keys away, and your hands never leave the keyboard.',
    );
  });
});
