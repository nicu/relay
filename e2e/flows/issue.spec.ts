import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  choose,
  comment,
  inboxRow,
  issueAssignee,
  issueCard,
  issuePriority,
  issueRow,
  issueStatus,
  shownTab,
  stripTab,
  openIssue,
  palette,
  pick,
  press,
  ready,
  run,
  show,
  toast,
  undo,
  waiting,
} from '../helpers';

test('My work lists my issues by what is next, or by status', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');

  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  // NW-250 (the possible regression's demo bug) is in progress too.
  await expect(page.getByTestId('issues-view-count')).toHaveText('10');
  // Next until another grouping is picked.
  await expect(page.getByTestId('group-header-title').first()).toHaveText(
    'Others wait on you',
  );
  await run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });
  await expect(page.getByTestId('group-header-title')).toHaveText([
    'To Do',
    'In Progress',
    'In Review',
    'Done',
  ]);
  await expect(page.getByTestId('group-header-count')).toHaveText([
    '3',
    '5',
    '1',
    '1',
  ]);
  const row = issueRow(page, 'NW-118');
  await expect(row.getByTestId('issue-row-title')).toHaveText(
    'Price list error states',
  );
  await expect(row.getByTestId('issue-row-epic')).toHaveText('Supplier portal');
});

test('Space peeks at an issue, a double click opens its page', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // A list: nothing beside it, even once a row is picked.
  const side = page.getByTestId('window-frame-inspector');
  await expect(side).toHaveCount(0);
  await issueRow(page, 'NW-118').click();
  await expect(side).toHaveCount(0);

  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Price list error states',
  );
  await expect(page.getByTestId('comment')).toHaveCount(2);
  // The peek: the issue at its smaller size, beside the list (no rail).
  await expect(page.getByTestId('issue-rail')).toHaveCount(0);

  await issueRow(page, 'NW-118').dblclick();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
  // In the window's tab, which now shows it: still one tab.
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);
  await expect(shownTab(page)).toContainText('NW-118');
  await expect(issueStatus(page)).toHaveText('In Progress');
  await expect(page.getByTestId('issue-rail')).toBeVisible();
});

test('your own comment reads You, beside your own picture', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  const mine = comment(page, 'Wired the CSV upload');
  await expect(mine.getByTestId('comment-author')).toHaveText('You');
  // The demo's face, from the avatar cache offline: named for you, not "You".
  const face = mine.getByTestId('comment-avatar');
  await expect(face).toHaveAccessibleName('Alex Morgan');
  await expect
    .poll(() => face.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test('the sidebar names the project, offline too', async ({ page }) => {
  await ready(page);
  await expect(
    page.locator('[data-testid="sidebar-project"][data-project-key="NW"]'),
  ).toContainText('Northwind');
});

test('a project pins first in the sidebar, or hides under Hidden', async ({
  page,
}) => {
  await ready(page);
  const projects = page.getByTestId('sidebar-project');
  const shipping = page.locator(
    '[data-testid="sidebar-project"][data-project-key="SHIP"]',
  );
  await expect(projects.first()).toHaveAttribute('data-project-key', 'NW');
  await shipping.click({ button: 'right' });
  await pick(page, 'projects-pin');
  await expect(projects.first()).toHaveAttribute('data-project-key', 'SHIP');

  await shipping.click({ button: 'right' });
  await pick(page, 'projects-hide');
  const hidden = page.getByTestId('sidebar-hidden-projects');
  await expect(hidden).toContainText('1');
  // Folded until opened.
  await expect(shipping).toHaveCount(0);
  await hidden.click();
  await shipping.click({ button: 'right' });
  await pick(page, 'projects-show');
  await expect(hidden).toHaveCount(0);
  // Hiding unpinned it: back in its place.
  await expect(projects.first()).toHaveAttribute('data-project-key', 'NW');
});

test('an issue with no epic takes one from its fields menu', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-220').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-panel')).toBeVisible();
  await expect(page.getByTestId('issue-epic')).toHaveCount(0);
  await page.getByTestId('issue-more-fields').click();
  await page.getByTestId('menu-item-epic').hover();
  await page
    .locator('[data-testid="menu-item-issue"][data-issue-key="NW-100"]')
    .click();
  await expect(page.getByTestId('issue-epic')).toContainText('Supplier portal');
});

test('a project’s page lists everything in it, whoever has it', async ({
  page,
}) => {
  await ready(page);
  await page
    .locator('[data-testid="sidebar-project"][data-project-key="NW"]')
    .click();
  await page.getByTestId('view-mode-switch-list').click();
  // Mine, others', and its epics, as Jira lists the project.
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await expect(issueRow(page, 'NW-127')).toBeVisible();
  await expect(issueRow(page, 'NW-100')).toBeVisible();

  // Its assignee filter: Sam's alone.
  await page
    .locator('[data-testid="issue-filter-bar-pill"][data-filter-id="assignee"]')
    .click();
  await page.getByTestId('menu-item-assignee').hover();
  await page.getByTestId('menu-item-sam-okafor').click();
  await expect(issueRow(page, 'NW-127')).toBeVisible();
  await expect(issueRow(page, 'NW-118')).toHaveCount(0);

  // Whose each is, on its card as on an epic's board.
  await page.getByTestId('view-mode-switch-board').click();
  await expect(
    issueCard(page, 'NW-127').getByTestId('issue-card-assignee'),
  ).toBeVisible();
});

test('a project’s page heads its issues with its progress', async ({
  page,
}) => {
  await ready(page);
  await page
    .locator('[data-testid="sidebar-project"][data-project-key="NW"]')
    .click();
  await page.getByTestId('view-mode-switch-list').click();
  // The epic page's head, over every issue in the project.
  await expect(page.getByTestId('epic-title')).toHaveText('Northwind');
  await expect(page.getByTestId('epic-summary')).toContainText(
    /\d+ open · \d+ unassigned · \d+ epics?/,
  );
  await expect(page.getByTestId('epic-progress-label')).toContainText(/\d/);

  // No pane of its own (its details are the filter bar's): Space peeks at
  // an issue.
  await expect(page.getByTestId('issue-details')).toHaveCount(0);
  await issueRow(page, 'NW-127').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-127');
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Supplier portal audit events',
  );
});

test('a project’s Roadmap has a row per epic, and a row opens it', async ({
  page,
}) => {
  await ready(page);
  await page
    .locator('[data-testid="sidebar-project"][data-project-key="NW"]')
    .click();
  // The Roadmap first, until another view is chosen.
  await expect(page.getByTestId('view-mode-switch-timeline')).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // Its burn-up, then a row per epic, grouped by how each is doing.
  await expect(page.getByTestId('epic-burnup')).toBeVisible();
  await expect(page.getByTestId('timeline-header-issue')).toHaveText('Epic');
  await expect(
    page
      .getByTestId('timeline-row')
      .filter({ has: page.getByTestId('timeline-row-count') }),
  ).toHaveCount(2);
  const epic = page.locator(
    '[data-testid="timeline-row"][data-issue-key="NW-100"]',
  );
  await expect(epic.getByTestId('timeline-row-count')).toHaveText(/\d+\/\d+/);
  await expect(epic.getByTestId('timeline-row-bar')).toHaveAttribute(
    'title',
    /Done \d+ · Scope \d+/,
  );

  // Today zooms to weeks around today; Fit gives the whole span back (View ›
  // Timeline: Zoom, the same commands from ⌘K).
  const gantt = page.getByTestId('epic-timeline-gantt');
  await palette(page, 'Scroll Timeline to Today');
  await press(page, 'Enter');
  await expect(gantt).toHaveAttribute('style', /--timeline-lane-w/);
  await palette(page, 'Fit Timeline to Width');
  await press(page, 'Enter');
  await expect(gantt).not.toHaveAttribute('style', /--timeline-lane-w/);

  // A click picks it and marks its row in the sidebar; Enter
  // opens its page.
  await epic.click();
  await expect(
    page.locator('[data-testid="sidebar-epic"][data-epic-id="epic:NW-100"]'),
  ).toHaveAttribute('data-marked', 'true');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('epic-title')).toHaveText('Supplier portal');
});

test('a project pins what nobody has picked up, and it leaves once taken', async ({
  page,
}) => {
  await ready(page);
  await page
    .locator('[data-testid="sidebar-project"][data-project-key="NW"]')
    .click();
  await page.getByTestId('view-mode-switch-list').click();
  const unclaimed = page.locator(
    '[data-testid="group-header"]:has-text("Unclaimed")',
  );
  await expect(unclaimed).toHaveCount(0);

  // No epic and, once given to nobody, no assignee: pinned first.
  await issueRow(page, 'NW-220').click({ button: 'right' });
  await page.getByTestId('menu-item-assignee').hover();
  await pick(page, 'unassigned');
  await expect(unclaimed).toBeVisible();
  await expect(unclaimed.getByTestId('group-header-detail')).toContainText(
    'no assignee and no epic · oldest',
  );
  await expect(page.getByTestId('group-header-title').first()).toHaveText(
    'Unclaimed',
  );
  await expect(page.getByTestId('issue-row').first()).toHaveAttribute(
    'data-issue-key',
    'NW-220',
  );

  // Taken: back in its status group.
  await issueRow(page, 'NW-220').click();
  await press(page, 'Alt+Shift+A');
  await expect(unclaimed).toHaveCount(0);
  await expect(issueRow(page, 'NW-220')).toBeVisible();
});

test('a project pins what nobody has updated in 60 working days, and it leaves once picked up', async ({
  page,
}) => {
  await ready(page);
  await page
    .locator('[data-testid="sidebar-project"][data-project-key="NW"]')
    .click();
  await page.getByTestId('view-mode-switch-list').click();
  const quiet = page.locator(
    '[data-testid="group-header"]:has-text("Gone quiet")',
  );
  // Tom's, untouched for four months: pinned whoever holds it.
  await expect(quiet).toBeVisible();
  await expect(quiet.getByTestId('group-header-detail')).toContainText(
    'untouched 60+ working days · oldest',
  );
  await expect(page.getByTestId('issue-row').first()).toHaveAttribute(
    'data-issue-key',
    'NW-150',
  );

  // Picked up: back in its status group.
  await issueRow(page, 'NW-150').click();
  await press(page, 'Alt+Shift+A');
  await expect(quiet).toHaveCount(0);
  await expect(issueRow(page, 'NW-150')).toBeVisible();
});

/**
 * Hovers `target` until `shown` shows. The fold reaches the heading through
 * main's store, and a row drawn again under a still pointer isn't :hover
 * until the pointer moves, so each try moves it off and back.
 */
async function hoverFor(page: Page, target: Locator, shown: Locator) {
  await expect(async () => {
    await page.mouse.move(0, 0);
    await target.hover();
    await expect(shown).toBeVisible({ timeout: 500 });
  }).toPass();
}

test('one toggle folds every project and unfolds them, after a reload too', async ({
  page,
}) => {
  await ready(page);
  const heading = page.locator(
    '[data-testid="sidebar-heading"][data-section="epics"]',
  );
  const collapse = heading.getByTestId('sidebar-heading-collapse-all');
  const expand = heading.getByTestId('sidebar-heading-expand-all');
  // The tree's rows of projects that fold, and the epics they show.
  const projects = page.locator(
    '[data-testid="virtual-row"][data-virtual-key^="project:"][aria-expanded]',
  );
  const epics = page.getByTestId('sidebar-epic');
  await expect(epics.first()).toBeVisible();
  const folds = async (expanded: 'true' | 'false') => {
    await expect(projects.first()).toBeVisible();
    for (const row of await projects.all()) {
      await expect(row).toHaveAttribute('aria-expanded', expanded);
    }
  };

  // Shown on hover only (the pointer first away from the heading).
  await page.mouse.move(0, 0);
  await expect(collapse).toBeHidden();
  await heading.hover();
  await expect(expand).toHaveCount(0);
  await collapse.click();
  await expect(epics).toHaveCount(0);
  await folds('false');
  await page.reload();
  await ready(page);
  await folds('false');
  await expect(epics).toHaveCount(0);

  // Everything folded: the toggle expands.
  await heading.hover();
  await expect(collapse).toHaveCount(0);
  await expand.click();
  await expect(epics.first()).toBeVisible();
  await folds('true');
  await page.reload();
  await ready(page);
  await folds('true');

  // The demo's one project folded by its chevron (it has no toggle of its
  // own): everything is folded again, so the heading's expands; the context
  // menu still has both.
  const project = page.getByTestId('sidebar-project').first();
  await project.hover();
  await expect(project.getByRole('button')).toHaveCount(0);
  await project.locator('[data-fold]').click();
  await expect(project.getByTestId('sidebar-project-trailing')).toBeVisible();
  await hoverFor(page, heading, expand);
  await heading.click({ button: 'right' });
  await pick(page, 'expand-all');
  await folds('true');
  await hoverFor(page, heading, collapse);
});

test('a mention in a comment shows as the person, set apart', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const mentioning = page
    .getByTestId('comment')
    .filter({ hasText: 'can you check the unknown-product copy' });
  await expect(mentioning.getByTestId('prose-mention')).toHaveText(
    '@Alex Morgan',
  );

  // The Inbox item about it draws the same comment, not a plain copy.
  await show(page, 'inbox');
  await inboxRow(page, 'NW-118').click();
  await expect(
    page.getByTestId('prose-mention').filter({ hasText: '@Alex Morgan' }),
  ).toBeVisible();
});

test('change status through its menu, and undo', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(issueStatus(page)).toHaveText('In Progress');

  await issueStatus(page).click();
  await expect(page.getByTestId('menu-item-to-do')).toBeVisible();
  await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
  await expect(page.getByTestId('menu-item-done')).toBeVisible();
  await pick(page, 'in-review');

  await expect(issueStatus(page)).toHaveText('In Review');
  await expect(toast(page)).toHaveText('Moved NW-118 to In Review');
  await expect(
    issueStatus(page).getByTestId('issue-status-mark'),
  ).toBeVisible();
  await expect(waiting(page)).toHaveText('1');

  await undo(page, 'Move NW-118 to In Review');

  await expect(issueStatus(page)).toHaveText('In Progress');
  await expect(waiting(page)).toHaveCount(0);
});

test('a status change moves the row to its group', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-121');
  await choose(page, issueStatus(page), 'done');
  await expect(issueStatus(page)).toHaveText('Done');

  await show(page, 'myWork');
  // By status: To Do less it, Done with it (the first test has them before).
  await run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });
  await expect(page.getByTestId('group-header-count')).toHaveText([
    '2',
    '5',
    '1',
    '2',
  ]);
  await expect(
    issueRow(page, 'NW-121').getByTestId('issue-row-status-mark'),
  ).toBeVisible();
});

test('change assignee and priority', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(issueAssignee(page)).toHaveText(/You/);

  await choose(page, issueAssignee(page), 'priya-nair');
  await expect(issueAssignee(page)).toHaveText(/Priya Nair/);
  await expect(waiting(page)).toHaveText('1');

  await issuePriority(page).click();
  await expect(page.getByTestId('menu-item-lowest')).toBeVisible();
  await pick(page, 'low');
  await expect(issuePriority(page)).toHaveText('Low');
  await expect(toast(page)).toHaveText('Changed the priority of NW-118');
  await expect(waiting(page)).toHaveText('2');

  // Back to what it was: the second change, then the first.
  await choose(page, issuePriority(page), 'high');
  await expect(issuePriority(page)).toHaveText('High');
  await undo(page, 'priority of NW-118');
  await expect(issuePriority(page)).toHaveText('Low');
  await undo(page, 'priority of NW-118');
  await undo(page, 'NW-118');
  await expect(issueAssignee(page)).toHaveText(/You/);
  await expect(waiting(page)).toHaveCount(0);
});

test('the assignee menu searches', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await issueAssignee(page).click();
  await page.getByTestId('menu-assign-nw-118-to-search').fill('tom');
  await expect(page.getByTestId('menu-item-tom-becker')).toBeVisible();
  await expect(page.getByTestId('menu-item-sam-okafor')).toHaveCount(0);
  await press(page, 'Enter');
  await expect(issueAssignee(page)).toHaveText(/Tom Becker/);
});

test('an issue given away says so in My work, undo takes it back', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  await choose(page, issueAssignee(page), 'sam-okafor');

  // It stays on the list until Jira has it, marked.
  await show(page, 'myWork');
  const mark = issueRow(page, 'NW-220').getByTestId('issue-row-assignee-mark');
  await expect(mark).toBeVisible();

  await undo(page, 'NW-220');
  await expect(issueAssignee(page)).toHaveText(/You/);
  await show(page, 'myWork');
  await expect(mark).toHaveCount(0);
});

test('select several issues, give them all away from the menu, and undo all at once', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  const keys = ['NW-118', 'NW-220'];
  const mark = (key: string) =>
    issueRow(page, key).getByTestId('issue-row-assignee-mark');
  // ⌘-click (Ctrl on Windows and Linux) adds a row to the selection.
  await issueRow(page, keys[0]).click();
  await issueRow(page, keys[1]).click({ modifiers: ['ControlOrMeta'] });

  // A right-click inside the selection: its Assignee changes both.
  await issueRow(page, keys[0]).click({ button: 'right' });
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByTestId('menu-item-assignee').hover();
  await pick(page, 'sam-okafor');
  await expect(toast(page)).toHaveText('Assigned 2 issues to Sam Okafor');
  // Each waits for Jira in the outbox, marked on its row.
  await expect(waiting(page)).toHaveText('2');
  for (const key of keys) await expect(mark(key)).toBeVisible();

  // One undo step takes both back.
  await undo(page, 'Assign 2 issues to Sam Okafor');
  await expect(waiting(page)).toHaveCount(0);
  for (const key of keys) await expect(mark(key)).toHaveCount(0);
  await openIssue(page, keys[1]);
  await expect(issueAssignee(page)).toHaveText(/You/);
});

test('write a comment, delete it, undo', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('issue-tabs-comments-count')).toHaveText('2');
  await expect(page.getByTestId('comment')).toHaveCount(2);

  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('Checked the copy with design');
  await page.getByTestId('issue-composer-comment').click();

  const mine = page
    .getByTestId('comment')
    .filter({ hasText: 'Checked the copy with design' });
  await expect(mine).toBeVisible();
  await expect(mine.getByTestId('comment-author')).toHaveText('You');
  // Not in Jira yet: it says so.
  await expect(mine.getByTestId('sync-mark')).toBeVisible();
  await expect(waiting(page)).toHaveText('1');
  await expect(page.getByTestId('issue-tabs-comments-count')).toHaveText('3');
  await expect(page.getByTestId('editor-comment')).not.toContainText(
    'Checked the copy',
  );

  await mine.hover();
  await mine.getByTestId('comment-menu').click();
  await pick(page, 'comments-delete');
  // A delete asks first when it's someone's words.
  const confirm = page.getByTestId('confirm-accept');
  if (await confirm.isVisible().catch(() => false)) await confirm.click();

  await expect(mine).toHaveCount(0);
  await expect(page.getByTestId('issue-tabs-comments-count')).toHaveText('2');

  await page.getByTestId('toast-action').click();

  await expect(mine).toBeVisible();
  await expect(page.getByTestId('issue-tabs-comments-count')).toHaveText('3');
});

test('reply to a comment from its hover button', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const theirs = page
    .getByTestId('comment')
    .filter({ hasNot: page.getByTestId('comment-author').getByText('You') })
    .first();
  const author = (
    await theirs.getByTestId('comment-author').innerText()
  ).trim();

  // The box opens under the comment, focused; Esc closes it.
  await theirs.hover();
  await theirs.getByTestId('comment-reply').click();
  const box = theirs.getByTestId('issue-reply');
  await expect(box).toBeVisible();
  await expect(box.getByTestId('editor-reply')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);

  await theirs.hover();
  await theirs.getByTestId('comment-reply').click();
  // Typed once the box has the focus, as a person would.
  await expect(box.getByTestId('editor-reply')).toBeFocused();
  await page.keyboard.type('On it');
  // The author's mention goes in first.
  await expect(box.getByTestId('editor-reply')).toContainText(
    `@${author} On it`,
  );
  await box.getByTestId('issue-reply-send').click();

  await expect(page.getByTestId('issue-reply')).toHaveCount(0);
  const reply = page.getByTestId('comment').filter({ hasText: 'On it' });
  await expect(reply).toBeVisible();
  await expect(reply.getByTestId('comment-body')).toContainText(`@${author}`);
  await expect(page.getByTestId('issue-tabs-comments-count')).toHaveText('3');
});

test('open in a tab, pin, close the tab', async ({ page }) => {
  await ready(page);
  await show(page, 'myWork');
  await expect(page.getByTestId('strip-tab')).toHaveCount(1);

  await issueRow(page, 'NW-118').click();
  await page.keyboard.press('Space');
  await page.getByTestId('issue-header-open-in-tab').click();

  const tab = stripTab(page, 'NW-118');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('strip-tab')).toHaveCount(2);
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');

  await page.getByTestId('issue-header-pin').click();
  await expect(toast(page)).toHaveText('Pinned NW-118');
  await expect(page.getByTestId('issue-header-pin')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(tab).toHaveAttribute('data-pinned', 'true');

  await press(page, 'Mod+W');
  await expect(toast(page)).toHaveText('Closed NW-118');
  await expect(tab).toHaveCount(0);
  // Back on My work (its peek may still show the issue, at its smaller size).
  await expect(page.getByTestId('issue-rail')).toHaveCount(0);
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');

  await undo(page, 'Close NW-118');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
});

test('back and forward walk where I have been', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await page.getByTestId('history-nav-back').click();
  await expect(page.getByTestId('issues-view-title')).toHaveText('My work');
  await page.getByTestId('history-nav-forward').click();
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-118');
});

test('a list is walked with the keyboard and changed from its row', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-121').click();
  // The peek follows the cursor.
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('issue-title')).toHaveText(
    'Supplier invoice totals off by a cent',
  );
  await press(page, 'Alt+P');
  await pick(page, 'high');
  await expect(toast(page)).toHaveText('Changed the priority of NW-221');
  await press(page, 'Enter');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-221');
  await expect(issuePriority(page)).toHaveText('High');
});

test('coming back to an issue shows the tab last chosen on it', async ({
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-250');
  await page.getByTestId('issue-tabs-activity').click();
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('issue-tabs-comments')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Back past My work (where NW-118 was opened from) to NW-250.
  await press(page, 'Mod+[');
  await press(page, 'Mod+[');
  await expect(page.getByTestId('issue-header-key')).toHaveText('NW-250');
  await expect(page.getByTestId('issue-tabs-activity')).toHaveAttribute(
    'aria-selected',
    'true',
  );
});
