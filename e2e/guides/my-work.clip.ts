// Theo's lists (docs/plans/docs-tutorials.md › Personas): a tech lead who
// triages, unblocks and updates issues all day. Each clip is a small story
// that stands alone: his need, how My work, Triage or Standup answers it,
// what it means. The clips of website/guide/my-work-tutorial.mdx, one test
// each. The demo (src/main/demo/seed.ts): ten issues of yours; others wait
// on NW-204 (it blocks Tom's NW-212), NW-112 (Sam asked your review) and
// NW-118 (Priya mentioned you); NW-112, NW-118 and NW-121 are Supplier
// portal's. Triage's NW-310 and NW-313 have suggestions
// (src/main/demo/evidence-triage.ts).

import type { Locator, Page } from '@playwright/test';
import {
  boardColumn,
  issueCard,
  issueRow,
  northwind,
  putOn,
  ready,
  run,
  show,
  toast,
} from '../helpers';
import { expect, test, type Clip } from './clips';

/** A row of the menu that's open, by its id's words (`status-group`). */
const item = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

/** A work page's row in the sidebar (`my-work`, `triage`). */
const nav = (page: Page, id: string) =>
  page.locator(`[data-testid="sidebar-nav"][data-nav-id="${id}"]`);

const main = (page: Page) => page.getByTestId('window-frame-main');

/** My work grouped by status, so groups and columns are ones a reader knows. */
const byStatus = (page: Page) =>
  run(page, 'issues.setDisplay', {
    view: 'my-work',
    change: { grouping: 'status' },
  });

// Morning: ten issues, which one first?
test('list, board, timeline', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('my-work/views', async () => {
    await clip.caption(
      'You have ten issues on your plate this morning. Which one comes first?',
    );
    await clip.caption(
      'My work lists every Jira issue assigned to you, sorted into groups.',
      { flash: nav(page, 'my-work'), label: 'My work' },
    );
    await clip.spotlight(main(page).getByTestId('group-header').first());
    await clip.caption(
      'The top group, Others wait on you, holds the issues someone is waiting on.',
    );
    await clip.spotlight(null);
    await clip.caption('Press ⌥⌘B to see the same issues as a board.');
    await clip.keys('Mod+Alt+B');
    await expect(page.getByTestId('issue-card').first()).toBeVisible();
    await clip.spotlight(boardColumn(page, 'Others wait on you'));
    await clip.caption(
      'The groups become columns, and Others wait on you is still first, on the left.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press ⌥⌘T for a timeline of how long each issue has been yours.',
    );
    await clip.keys('Mod+Alt+T');
    await expect(page.getByTestId('view-mode-switch-timeline')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await clip.beat();
    await clip.caption('Press ⌥⌘L to go back to the list.');
    await clip.keys('Mod+Alt+L');
    await expect(issueRow(page, 'NW-118')).toBeVisible();
    await clip.caption(
      'List, board or timeline: whoever is waiting on you always comes first.',
    );
  });
});

// Theo would rather see My work the way Jira's board does: by status.
test('view options', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('my-work/view-options', async () => {
    await clip.caption(
      'My work lists the issues assigned to you. Today you want them by Jira status.',
      { flash: nav(page, 'my-work'), label: 'My work' },
    );
    await clip.caption(
      'Click View, at the top of the list, to change how it’s arranged.',
      { flash: page.getByTestId('issue-view-controls-display') },
    );
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.caption(
      'The View menu sets the grouping, the order and the columns. Group by Status.',
      { flash: item(page, 'grouping') },
    );
    await clip.point(item(page, 'grouping'));
    await expect(item(page, 'status')).toBeVisible();
    await clip.click(item(page, 'status'));
    await clip.keys('Escape');
    const first = main(page).getByTestId('group-header').first();
    await expect(first.getByTestId('group-header-title')).toHaveText('To Do');
    await clip.spotlight(first);
    await clip.caption(
      'Your issues are grouped by status now, with To Do at the top.',
    );
    await clip.spotlight(null);
    await clip.caption('Press ⇧⌘O to reverse the order of the groups.');
    await clip.keys('Mod+Shift+O');
    await clip.beat();
    await clip.caption(
      'Relay remembers how you arranged the list, even after a restart.',
    );
  });
});

// Only the urgent ones, before the planning call.
test('filters', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  const pill = page.locator(
    '[data-testid="issue-filter-bar-pill"][data-filter-id="priority"]',
  );
  await clip.record('my-work/filters', async () => {
    await clip.caption(
      'Before a planning call, you want to see only your high-priority issues.',
    );
    await clip.caption(
      'Click Filter above the list, or press ⇧⌘F. Then choose Priority, then High.',
      { flash: page.getByTestId('issue-filter-bar-add') },
    );
    await clip.click(page.getByTestId('issue-filter-bar-add'));
    await clip.point(item(page, 'priority'));
    await clip.click(item(page, 'high'));
    await expect(pill).toBeVisible();
    await clip.spotlight(pill);
    await clip.caption(
      'The filter now sits in the bar above the list, ready to change or remove.',
    );
    await clip.spotlight(page.getByTestId('issue-filter-bar-count'));
    await clip.caption('The bar also counts how many issues still show.');
    await clip.spotlight(null);
    await clip.caption(
      'Only the urgent ones are left. Click Clear to bring back the rest.',
      { flash: page.getByTestId('issue-filter-bar-clear') },
    );
  });
});

// NW-118's pull request is up: it goes to review.
test('board: drag a card to another column', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await byStatus(page);
  await page.getByTestId('view-mode-switch-board').click();
  const card = issueCard(page, 'NW-118');
  await expect(card).toBeVisible();
  const inReview = boardColumn(page, 'In Review');
  const moved = inReview.locator(
    '[data-testid="issue-card"][data-issue-key="NW-118"]',
  );
  await clip.record('my-work/board-drag', async () => {
    await clip.caption(
      'Here are your issues as a board, with a column for each Jira status.',
    );
    await clip.caption(
      'The pull request for NW-118 is up, so the issue should move to review.',
      { flash: card },
    );
    await clip.flash(inReview, { label: 'In Review', hold: true });
    await clip.caption(
      'Drag its card to the In Review column. Columns it can’t move to fade out.',
    );
    await drag(page, clip, card, inReview);
    await expect(moved).toBeVisible();
    await clip.flash(null);
    await clip.spotlight(moved);
    await clip.caption(
      'NW-118 is In Review now, and Relay tells Jira for you.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Moved without leaving the board. Press ⌘Z if you change your mind.',
    );
  });
});

// Three supplier stories just became urgent.
test('several issues changed at once', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await byStatus(page);
  const keys = ['NW-112', 'NW-118', 'NW-121'];
  await clip.record('my-work/bulk', async () => {
    await clip.caption(
      'The supplier portal just became urgent, and three of its stories are yours.',
      { flash: keys.map((key) => issueRow(page, key)) },
    );
    await clip.caption(
      'Raise them all at once: ⌘-click each story to select all three.',
    );
    for (const key of keys)
      await clip.click(issueRow(page, key), { modifiers: ['ControlOrMeta'] });
    await expect(
      page
        .locator('[data-testid="virtual-row"][aria-selected="true"]')
        .filter({ has: page.locator('[data-issue-key]') }),
    ).toHaveCount(keys.length);
    await clip.caption(
      'Press P, type High, then Enter. The change goes to all three.',
    );
    await clip.keys('p');
    await clip.type('high');
    await clip.keys('Enter');
    await expect(toast(page).first()).toContainText('3 issues');
    await clip.spotlight(toast(page).first());
    await clip.caption(
      'All three are High priority now, changed in a single step.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Three issues, one change, and one ⌘Z would undo all of it.',
    );
  });
});

// New work came in overnight, with nobody on it.
test('Triage: accept a suggestion', async ({ page, clip, jira }) => {
  // Jira links them as the demo does, so Triage's refresh keeps the links
  // the suggestions come from (the fake starts with no links).
  const links = [
    ['NW-310', 'NW-301'],
    ['NW-310', 'NW-302'],
    ['NW-313', 'NW-302'],
  ];
  for (const [index, [from, to]] of links.entries())
    jira.state.links.push({
      id: String(39_000 + index),
      type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
      inwardIssue: from,
      outwardIssue: to,
    });
  await ready(page);
  await putOn(page, 'triage', ['NW-310', 'NW-313', 'NW-312']);
  // The sidebar read Triage as the app opened, before these links were in
  // Jira: read it again now, so its suggestions have them.
  await show(page, 'triage');
  await run(page, 'view.refresh');
  await expect(
    issueRow(page, 'NW-310').getByTestId('issue-row-suggested'),
  ).toBeVisible();
  await show(page, 'myWork');
  const epic = page.locator(
    '[data-testid="triage-suggestion"][data-kind="epic"]',
  );
  await clip.record('my-work/triage', async () => {
    await clip.caption(
      'New work came in overnight. Whose is it, and where does it belong?',
    );
    const triageNav = page.locator(
      '[data-testid="sidebar-nav"][data-nav-id="triage"]',
    );
    await clip.caption('Open Triage from the sidebar.', { flash: triageNav });
    await clip.click(triageNav);
    await expect(issueRow(page, 'NW-310')).toBeVisible();
    await clip.caption(
      'Triage lists new issues that nobody has picked up yet: no assignee, no epic.',
      { flash: nav(page, 'triage'), label: 'Triage' },
    );
    await clip.spotlight(
      issueRow(page, 'NW-310').getByTestId('issue-row-suggested'),
    );
    await clip.caption(
      'The sparkle on NW-310 means Relay has a suggestion for where it goes.',
    );
    await clip.spotlight(null);
    await clip.click(issueRow(page, 'NW-310'));
    await expect(page.getByTestId('triage-suggestions')).toBeVisible();
    await clip.spotlight(epic);
    await clip.caption(
      'It suggests the Refunds v2 epic, because the issues NW-310 links to are there.',
    );
    await clip.spotlight(null);
    await clip.caption('Click Accept to put NW-310 in that epic.', {
      flash: epic.getByTestId('triage-suggestion-accept'),
    });
    await clip.click(epic.getByTestId('triage-suggestion-accept'));
    await expect(issueRow(page, 'NW-310')).toHaveCount(0);
    await clip.caption(
      'NW-310 is in its epic and off Triage, with a single click.',
    );
  });
});

// Standup is soon, and yesterday is a blur.
test('Standup', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  const list = page.getByTestId('list-issues');
  await clip.record('my-work/standup', async () => {
    await clip.caption(
      'The team standup is soon, and you can’t quite remember what you did yesterday.',
    );
    await clip.caption(
      'My work, your list of issues, has a Standup view. Click it at the top.',
      { flash: page.getByTestId('my-work-views-standup') },
    );
    await clip.click(page.getByTestId('my-work-views-standup'));
    await expect(list.getByTestId('group-header-title').first()).toBeVisible();
    await clip.caption(
      'Relay writes your standup for you, from the work it saw you do.',
    );
    await clip.spotlight(list.getByTestId('group-header').first());
    await clip.caption(
      'Your issues are grouped by what you did and what comes next.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press ⇧⌘S to copy the whole standup. It works from anywhere in Relay.',
    );
    await clip.keys('Mod+Shift+S');
    await expect(toast(page).first()).toContainText('Copied standup');
    await clip.spotlight(toast(page).first());
    await clip.beat();
    await clip.spotlight(null);
    await clip.caption(
      'Paste it into the team chat, with nothing left to type.',
    );
  });
});

// Off tomorrow: who'll be waiting on Theo?
test('who waits on you, and the handover', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('my-work/handover', async () => {
    await clip.caption(
      'You’re away tomorrow. Before you go, who is waiting on you?',
    );
    await clip.caption(
      'My work, the list of issues assigned to you, has the answer.',
      { flash: nav(page, 'my-work'), label: 'My work' },
    );
    await clip.spotlight(page.getByTestId('blocking-notice'));
    await clip.caption(
      'The notice at the top says NW-204 blocks Tom’s NW-212, so Tom is stuck.',
    );
    await clip.spotlight(issueRow(page, 'NW-112').getByTestId('issue-row-tag'));
    await clip.caption(
      'And the tag on NW-112 says Sam is waiting for your review.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press ⌘K to search Relay’s actions, then run Copy handover.',
    );
    await clip.keys('Mod+K');
    await clip.type('Copy handover');
    await clip.keys('Enter');
    await expect(toast(page).first()).toBeVisible();
    await clip.spotlight(toast(page).first());
    await clip.caption(
      'Copied: one message for your team, going through your issues one by one.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Paste it before you leave, and nobody is left guessing.',
    );
  });
});

// Northwind's whole backlog is a long scroll.
test('sticky group headers', async ({ page, clip }) => {
  await ready(page);
  await northwind(page).click();
  await page.getByTestId('view-mode-switch-list').click();
  await expect(issueRow(page, 'NW-118')).toBeVisible();
  await clip.record('my-work/sticky-headers', async () => {
    await clip.caption(
      'This is every issue in the Northwind project, a long list to scroll through.',
      { flash: northwind(page), label: 'Northwind' },
    );
    await clip.point(main(page).getByTestId('issue-row').first());
    for (let step = 0; step < 12; step++) {
      await page.mouse.wheel(0, 60);
      await clip.beat(60);
    }
    await clip.spotlight(main(page).getByTestId('group-header').first());
    await clip.caption(
      'The header of each group stays at the top while its rows scroll under it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Even deep in a long list, you always know which group you’re in.',
    );
  });
});

/** Drags `target` onto `to` with the drawn hand, slowly, as a person does. */
async function drag(page: Page, clip: Clip, target: Locator, to: Locator) {
  await clip.point(target);
  const from = await target.boundingBox();
  const into = await to.boundingBox();
  if (!from || !into) throw new Error('Nothing to drag: it isn’t shown.');
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const dx = into.x + into.width / 2 - x;
  const dy = into.y + Math.min(into.height / 2, 160) - y;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 24; step++) {
    await page.mouse.move(x + (dx * step) / 24, y + (dy * step) / 24);
    await clip.beat(20);
  }
  await page.mouse.up();
}
