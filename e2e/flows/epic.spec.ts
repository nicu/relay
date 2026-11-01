import { expect, test } from '../app';
import {
  boardColumn,
  issueCard,
  issueRow,
  openEpic,
  press,
  ready,
  toast,
  undo,
  waiting,
} from '../helpers';

test('an epic shows its head, its progress and its issues', async ({
  page,
}) => {
  await ready(page);
  await openEpic(page, 'NW-100');

  await expect(page.getByTestId('epic-title')).toHaveText('Checkout redesign');
  await expect(page.getByTestId('epic-summary')).toContainText(
    'One-page checkout',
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
    'Address autocomplete on checkout',
  );
  await press(page, 'Mod+Alt+1');
  await expect(page.getByTestId('issue-rail')).toBeVisible();
  await press(page, 'Mod+Alt+2');
  await expect(page.getByTestId('issue-title')).toBeVisible();
});

test('the other epic keeps its own issues', async ({ page }) => {
  await ready(page);
  await openEpic(page, 'NW-200');
  await expect(page.getByTestId('epic-title')).toHaveText(
    'Mobile offline mode',
  );
  await expect(issueRow(page, 'NW-204')).toBeVisible();
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);
});
