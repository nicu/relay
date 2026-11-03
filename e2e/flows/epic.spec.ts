import { expect, test } from '../app';
import {
  boardColumn,
  issueCard,
  issueRow,
  openEpic,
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
  await page.getByTestId('view-mode-switch-board').click();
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

test('the people filter always offers Unassigned, and picks the unassigned', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');
  const count = page.getByTestId('issue-filter-bar-count');
  const unassigned = page.getByTestId('menu-item-unassigned');

  // Every issue has someone: still offered, with none.
  await press(page, 'Mod+F');
  await expect(unassigned).toContainText('0');
  await unassigned.click();
  await expect(count).toHaveText('0 of 6 issues');
  await page.getByTestId('issue-filter-bar-clear').click();

  // One given to nobody is the one it shows.
  await issueRow(page, 'NW-127').click({ button: 'right' });
  await page.getByTestId('menu-item-assignee').hover();
  await pick(page, 'unassigned');
  await press(page, 'Mod+F');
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
