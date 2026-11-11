import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  assistantOn,
  boardColumn,
  issueCard,
  issueRow,
  openEpic,
  palette,
  pick,
  press,
  ready,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

test('an epic shows its head, its progress and its issues', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');

  await expect(page.getByTestId('epic-title')).toHaveText('Supplier portal');
  await expect(page.getByTestId('epic-summary')).toContainText(
    'Suppliers keep their own price lists',
  );
  await expect(page.getByTestId('epic-progress-label')).toContainText(/\d/);
  await expect(page.getByTestId('issue-row')).toHaveCount(6);
  await expect(issueRow(page, 'NW-127')).toBeVisible();
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-100');
});

test('list, board and timeline show the same issues', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await expect(page.getByTestId('issue-row')).toHaveCount(6);

  await page.getByTestId('view-mode-switch-board').click();
  await expect(page.getByTestId('issue-card')).toHaveCount(6);
  await expect(page.getByTestId('issue-row')).toHaveCount(0);
  await expect(page.getByTestId('board-column-title')).toHaveText([
    'To Do',
    'In Progress',
    'In Review',
    'Done',
  ]);

  await page.getByTestId('view-mode-switch-timeline').click();
  await expect(page.getByTestId('timeline-row')).toHaveCount(6);
  await expect(page.getByTestId('issue-card')).toHaveCount(0);
  await expect(page.getByTestId('epic-burnup')).toBeVisible();

  await page.getByTestId('view-mode-switch-list').click();
  await expect(page.getByTestId('issue-row')).toHaveCount(6);
});

test('the same switch answers its keys', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await press(page, 'Mod+Alt+B');
  await expect(page.getByTestId('board')).toBeVisible();
  await press(page, 'Mod+Alt+T');
  await expect(page.getByTestId('epic-timeline')).toBeVisible();
  await press(page, 'Mod+Alt+L');
  await expect(page.getByTestId('issue-row')).toHaveCount(6);
});

test('move a card with the keyboard, and undo', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();

  const card = () => issueCard(page, 'NW-121');
  await expect(boardColumn(page, 'To Do').locator(card())).toHaveCount(1);
  await expect(
    boardColumn(page, 'To Do').getByTestId('board-column-count'),
  ).toHaveText('2');

  await card().click();
  await press(page, 'Shift+ArrowRight');

  await expect(toast(page)).toHaveText('Moved NW-121 to In Progress');
  await expect(boardColumn(page, 'In Progress').locator(card())).toHaveCount(1);
  await expect(boardColumn(page, 'To Do').locator(card())).toHaveCount(0);
  await expect(card().getByTestId('issue-card-status-mark')).toBeVisible();
  await expect(waiting(page)).toHaveText('1');
  await expect(
    boardColumn(page, 'To Do').getByTestId('board-column-count'),
  ).toHaveText('1');

  await undo(page, 'Move NW-121 to In Progress');

  await expect(boardColumn(page, 'To Do').locator(card())).toHaveCount(1);
  await expect(boardColumn(page, 'In Progress').locator(card())).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);
});

test('drag a selection of cards to another column, and undo all at once', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();

  const todo = boardColumn(page, 'To Do');
  const doing = boardColumn(page, 'In Progress');
  const cards = todo.getByTestId('issue-card');
  await expect(cards).toHaveCount(2);
  const keys = await cards.evaluateAll((all) =>
    all.map((card) => card.getAttribute('data-issue-key') ?? ''),
  );
  const before = await doing.getByTestId('issue-card').count();

  // ⌘-click (Ctrl on Windows and Linux) adds a card to the selection; a
  // drag from inside it takes both.
  await issueCard(page, keys[0]).click();
  await issueCard(page, keys[1]).click({ modifiers: ['ControlOrMeta'] });
  // HTML5 drag events, as a mouse drag sends them.
  const data = await page.evaluateHandle(() => new DataTransfer());
  await issueCard(page, keys[0]).dispatchEvent('dragstart', {
    dataTransfer: data,
  });
  await doing.dispatchEvent('dragover', { dataTransfer: data });
  await doing.dispatchEvent('drop', { dataTransfer: data });
  await issueCard(page, keys[0]).dispatchEvent('dragend', {
    dataTransfer: data,
  });

  await expect(toast(page)).toHaveText('Moved 2 issues to In Progress');
  await expect(todo.getByTestId('issue-card')).toHaveCount(0);
  for (const key of keys)
    await expect(doing.locator(issueCard(page, key))).toHaveCount(1);
  await expect(waiting(page)).toHaveText('2');

  // One undo step puts both back.
  await undo(page, 'Move 2 issues to In Progress');
  await expect(todo.getByTestId('issue-card')).toHaveCount(2);
  await expect(doing.getByTestId('issue-card')).toHaveCount(before);
  await expect(waiting(page)).toHaveCount(0);
});

test('a moved card is moved in the list too', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();
  await issueCard(page, 'NW-118').click();
  await press(page, 'Shift+ArrowLeft');
  await expect(
    boardColumn(page, 'To Do').locator(issueCard(page, 'NW-118')),
  ).toHaveCount(1);

  await page.getByTestId('view-mode-switch-list').click();
  await expect(
    issueRow(page, 'NW-118').getByTestId('issue-row-status-mark'),
  ).toBeVisible();
  await expect(page.getByTestId('group-header-count').first()).toHaveText('3');
});

test('picking a card shows it beside the epic', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  // The board by its keys: the floating chat lies over the layout switch.
  await press(page, 'Mod+Alt+B');
  await issueCard(page, 'NW-112').click();
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Supplier price list import',
  );
  await press(page, 'Mod+Alt+1');
  await expect(page.getByTestId('issue-rail')).toBeVisible();
  await press(page, 'Mod+Alt+2');
  await expect(page.getByTestId('issue-title')).toBeVisible();
});

test('the other epic keeps its own issues', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-200');
  await expect(page.getByTestId('epic-title')).toHaveText('Order tracking');
  await expect(issueRow(page, 'NW-204')).toBeVisible();
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
});

/** The issue rows and cards selected (the sidebar's own row aside). */
const selectedIssues = (page: Page) =>
  page
    .locator('[data-testid="virtual-row"][aria-selected="true"]')
    .filter({ has: page.locator('[data-issue-key]') });

/** The window's chat's title: its conversation's, or `New chat`. */
const chatTitle = (page: Page) => page.getByTestId('assistant-chat-title');

test('deselecting leaves the window’s chat as it was', async ({
  page,
  app,
}) => {
  await ready(page);
  await assistantOn(page, app);
  await openEpic(page, 'NW-100');
  const selected = selectedIssues(page);
  await issueRow(page, 'NW-112').click();
  await press(page, 'Mod+J');
  const chat = page.getByTestId('assistant-chat');
  await expect(chat).toBeVisible();
  // A new chat: its title doesn't follow the selection.
  await expect(chatTitle(page)).toHaveText('New chat');

  // Esc in the list: nothing selected, the chat as it was.
  await issueRow(page, 'NW-112').click();
  await press(page, 'Escape');
  await expect(selected).toHaveCount(0);
  await expect(chatTitle(page)).toHaveText('New chat');

  // A click on the empty space under the rows.
  await issueRow(page, 'NW-112').click();
  const rows = page.getByTestId('epic-page-body').getByTestId('list-issues');
  const under = (await rows.boundingBox())!;
  await page.mouse.click(under.x + 40, under.y + under.height + 24);
  await expect(selected).toHaveCount(0);

  // On the board, under a column's cards; Esc in the board keeps the chat
  // open (only Esc in the chat folds it).
  // The board by its keys: the floating chat lies over the layout switch.
  await press(page, 'Mod+Alt+B');
  await issueCard(page, 'NW-112').click();
  const column = page
    .getByTestId('board-column')
    .filter({ has: issueCard(page, 'NW-112') });
  const card = (await column.getByTestId('issue-card').last().boundingBox())!;
  await page.mouse.click(card.x + card.width / 2, card.y + card.height + 40);
  await expect(selected).toHaveCount(0);
  await press(page, 'Escape');
  await expect(chat).toBeVisible();
});

test('the floating chat stays as pages change, its chats as status bar tabs', async ({
  page,
  app,
}) => {
  await ready(page);
  await assistantOn(page, app);
  await openEpic(page, 'NW-100');
  await issueRow(page, 'NW-112').click();
  await press(page, 'Mod+J');
  const chat = page.getByTestId('assistant-chat');
  await expect(page.getByTestId('assistant-float')).toBeVisible();
  await expect(page.getByTestId('status-bar')).toBeVisible();
  const box = page.getByTestId('assistant-chat-composer').getByRole('textbox');
  await expect(box).toBeFocused();

  // A new chat is about what the page shows: its context over the box,
  // never a tag in it, following the selection.
  const context = chat.getByTestId('chat-context');
  await expect(context).toHaveAttribute('data-context', 'NW-112');
  await expect(chat.getByTestId('issue-tag')).toHaveCount(0);
  await issueRow(page, 'NW-127').click();
  await expect(context).toHaveAttribute('data-context', 'NW-127');

  // × takes the context off.
  await chat.getByTestId('chat-context-remove').click();
  await expect(context).toHaveCount(0);

  // `#` leads with what the page shows.
  await box.click();
  await page.keyboard.type('#');
  await expect(page.getByText('This page', { exact: true })).toBeVisible();
  await press(page, 'Escape');

  // Asked: the chat is a tab in the status bar, on while it shows.
  await box.click();
  await page.keyboard.type('what is left?');
  await press(page, 'Enter');
  const tabs = page.getByTestId('chat-tabs');
  const tab = tabs.getByRole('tab', { name: /what is left/ });
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(context).toHaveCount(0);

  // Minimise folds it into its tab; the tab brings it back.
  await page.getByTestId('assistant-chat-minimise').click();
  await expect(chat).toHaveCount(0);
  await expect(tab).toHaveAttribute('aria-selected', 'false');
  await tab.click();
  await expect(chat).toBeVisible();

  // Another page: the chat is still there, as it was.
  await press(page, 'Mod+2');
  await expect(chat).toBeVisible();
  await expect(chatTitle(page)).toContainText('what is left');

  // ✦ in the status bar: a new chat, the asked one keeping its tab.
  await page.getByTestId('status-bar-assistant').click();
  await expect(chatTitle(page)).toHaveText('New chat');
  await expect(tab).toHaveAttribute('aria-selected', 'false');

  // Chats, from the status bar: All chats, then New chat.
  await page.getByTestId('status-bar-history').click();
  await expect(page.getByTestId('menu-item-all-chats')).toBeVisible();
  await expect(page.getByTestId('menu-item-new-chat')).toBeVisible();
  await press(page, 'Escape');

  // Expanded, it's the Assistant page; Float brings it back over the page.
  await tab.click();
  await page.getByTestId('assistant-chat-expand').click();
  await expect(page.getByTestId('assistant-float')).toHaveCount(0);
  await page.getByTestId('conversation-header-float').click();
  await expect(page.getByTestId('assistant-float')).toBeVisible();
  await expect(chatTitle(page)).toContainText('what is left');

  // The demo's model never answers, so the question is still running: ⌘.
  // stops it (Esc in the box would stop it first, by design).
  await box.click();
  await press(page, 'Mod+.');
  await expect(page.getByTestId('conversation-composer-stop')).toHaveCount(0);

  // Esc in the box leaves it, a second folds the chat; ⌘J brings it back
  // with its box focused, and folds it from there.
  await box.click();
  await press(page, 'Escape');
  await expect(chat).toBeVisible();
  await press(page, 'Escape');
  await expect(chat).toHaveCount(0);
  await press(page, 'Mod+J');
  await expect(box).toBeFocused();
  await press(page, 'Mod+J');
  await expect(chat).toHaveCount(0);

  // × closes the chat and its tab; it stays in Chats.
  await tab.click();
  await page.getByTestId('assistant-chat-close').click();
  await expect(chat).toHaveCount(0);
  await expect(tab).toHaveCount(0);
});

test('Deselect All on any issue list, from ⌘K', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  const selected = selectedIssues(page);
  await page.getByTestId('issue-row').first().click();
  await expect(selected).toHaveCount(1);
  await palette(page, '>deselect all');
  await press(page, 'Enter');
  await expect(selected).toHaveCount(0);
});

test('the people filter always offers Unassigned, and picks the unassigned', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  const count = page.getByTestId('issue-filter-bar-count');
  const unassigned = page.getByTestId('menu-item-unassigned');

  // Every issue has someone: still offered, with none.
  await press(page, 'Mod+Alt+F');
  await expect(unassigned).toContainText('0');
  await unassigned.click();
  await expect(count).toHaveText('0 of 6 issues');
  await page.getByTestId('issue-filter-bar-clear').click();

  // One given to nobody is the one it shows.
  await issueRow(page, 'NW-127').click({ button: 'right' });
  await page.getByTestId('menu-item-assignee').hover();
  await pick(page, 'unassigned');
  await press(page, 'Mod+Alt+F');
  await expect(unassigned).toContainText('1');
  await unassigned.click();
  await expect(count).toHaveText('1 of 6 issues');
  await expect(issueRow(page, 'NW-127')).toBeVisible();
  await expect(page.getByTestId('issue-row')).toHaveCount(1);
});

test('Worked on shows what you logged, moved, commented, edited or were given', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('issue-filter-bar-add').click();
  await page.getByTestId('menu-item-worked-on').hover();
  await pick(page, 'this-week');

  // Today's own changes (NW-112, NW-118) and NW-221, which Tom gave you.
  await expect(
    page
      .getByTestId('issue-filter-bar-pill')
      .filter({ hasText: 'Worked on: this week' }),
  ).toBeVisible();
  await expect(page.getByTestId('issue-filter-bar-count')).toHaveText(
    '3 of 6 issues',
  );
  for (const key of ['NW-112', 'NW-118', 'NW-221'])
    await expect(issueRow(page, key)).toBeVisible();
  await expect(issueRow(page, 'NW-127')).toHaveCount(0);

  // My work offers it too, with last month's worklogs.
  await show(page, 'myWork');
  await page.getByTestId('issue-filter-bar-add').click();
  await page.getByTestId('menu-item-worked-on').hover();
  await expect(page.getByTestId('menu-item-last-month')).toBeVisible();
});

test('a release in the rail shows its issues, on an epic’s page and a project’s', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  const release = (name: string) =>
    page.locator(`[data-testid="release-row"][data-release="${name}"]`);
  const pill = page
    .getByTestId('issue-filter-bar-pill')
    .filter({ hasText: 'Release:' });
  const count = page.getByTestId('issue-filter-bar-count');

  // The epic's releases: 4.1 all done, 4.2 none yet.
  await expect(release('4.1')).toContainText('1/1');
  await expect(release('4.2')).toContainText('0/3');

  // A click filters the page to that release alone.
  await release('4.2').click();
  await expect(pill).toHaveText(/Release: 4\.2/);
  await expect(count).toHaveText('3 of 6 issues');
  for (const key of ['NW-112', 'NW-118', 'NW-127'])
    await expect(issueRow(page, key)).toBeVisible();
  await expect(issueRow(page, 'NW-124')).toHaveCount(0);
  // The rail shows which: that release's row is selected.
  await expect(release('4.2')).toHaveAttribute('data-selected', 'true');
  await expect(release('4.1')).not.toHaveAttribute('data-selected');

  // Another replaces it; the filter menu offers it too.
  await release('4.1').click();
  await expect(pill).toHaveText(/Release: 4\.1/);
  await expect(count).toHaveText('1 of 6 issues');
  await page.getByTestId('issue-filter-bar-add').click();
  await page.getByTestId('menu-item-release').hover();
  await expect(page.getByTestId('menu-item-no-release')).toContainText('2');
  await press(page, 'Escape');
  await press(page, 'Escape');
  await undo(page, /Filter by release/i);
  await expect(pill).toHaveText(/Release: 4\.2/);

  // The selected release again shows every issue.
  await release('4.2').click();
  await expect(pill).toHaveCount(0);
  await expect(count).toHaveText('6 issues');
  await expect(release('4.2')).not.toHaveAttribute('data-selected');

  // A project's rail does the same over all its epics.
  await page.getByTestId('sidebar-project').click();
  await page.getByTestId('view-mode-switch-list').click();
  await release('4.1').click();
  await expect(pill).toHaveText(/Release: 4\.1/);
  await expect(issueRow(page, 'NW-124')).toBeVisible();
  await expect(issueRow(page, 'NW-215')).toBeVisible();
  await expect(page.getByTestId('issue-row')).toHaveCount(2);
});

test('a project’s Roadmap shows the epics holding the issues its filters let through', async ({
  page,
}) => {
  await ready(page);
  // A project opens on its Roadmap: both epics hold issues.
  await page.getByTestId('sidebar-project').click();
  await page.getByTestId('view-mode-switch-timeline').click();
  const rows = page.getByTestId('timeline-row');
  await expect(rows).toHaveCount(2);

  // Sam has one issue, in Supplier portal: its row alone, counting it.
  await press(page, 'Mod+Alt+F');
  await pick(page, 'sam-okafor');
  await expect(rows).toHaveCount(1);
  const portal = page.locator(
    '[data-testid="timeline-row"][data-issue-key="NW-100"]',
  );
  await expect(portal).toBeVisible();
  await expect(portal.getByTestId('timeline-row-count')).toHaveText('0/1');

  // Nobody's issues in an epic: none left, and why.
  await page.getByTestId('issue-filter-bar-clear').click();
  await press(page, 'Mod+Alt+F');
  await pick(page, 'unassigned');
  await expect(page.getByTestId('roadmap-filtered')).toBeVisible();
  await page.getByTestId('issue-filter-bar-clear').click();
  await expect(rows).toHaveCount(2);
});

test('a project’s page keeps View and the layout switch in its filter bar, as an epic’s page', async ({
  page,
}) => {
  await ready(page);
  await page.getByTestId('sidebar-project').click();
  const bar = page.getByTestId('issue-filter-bar');
  await expect(bar.getByTestId('issue-view-controls-display')).toBeVisible();
  await expect(bar.getByTestId('view-mode-switch-timeline')).toBeVisible();
  // The header keeps New issue alone.
  await expect(page.getByTestId('issue-view-controls-display')).toHaveCount(1);
  await expect(page.getByTestId('view-mode-switch-list')).toHaveCount(1);
});

test('View › Columns hides a column; its box keeps the menu open, its row closes it', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  await page.getByTestId('view-mode-switch-board').click();
  const titles = page.getByTestId('board-column-title');
  await page.getByTestId('issue-view-controls-display').click();
  await page.getByTestId('menu-item-columns').hover();
  const inReview = page.getByTestId('menu-item-in-review');
  await expect(inReview).toHaveAttribute('aria-checked', 'true');

  // The box: the column goes, issues and all, and the menu stays open.
  await page.getByTestId('menu-item-in-review-toggle').click();
  await expect(inReview).toHaveAttribute('aria-checked', 'false');
  await expect(titles).toHaveText(['To Do', 'In Progress', 'Done']);
  await page.getByTestId('menu-item-in-review-toggle').click();
  await expect(inReview).toHaveAttribute('aria-checked', 'true');
  await expect(titles).toHaveText([
    'To Do',
    'In Progress',
    'In Review',
    'Done',
  ]);

  // The row itself: toggles, and the menu closes.
  await inReview.click();
  await expect(page.getByTestId('menu-item-columns')).toHaveCount(0);
  await expect(titles).toHaveText(['To Do', 'In Progress', 'Done']);

  // A single option has no box: Empty Status Columns is a plain row.
  await page.getByTestId('issue-view-controls-display').click();
  await expect(
    page.getByTestId('menu-item-empty-status-columns-toggle'),
  ).toHaveCount(0);
});
