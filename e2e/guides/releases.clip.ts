// Priya's release week (docs/plans/docs-tutorials.md › Personas): will 4.2
// make it, what doesn't, and the notes. The clips of
// website/guide/releases-tutorial.mdx, one test each. The demo
// (src/main/demo/seed.ts): Northwind shipped 4.1, 4.2 is current across
// Northwind and Shipping, 4.3 is next.

import type { Page } from '@playwright/test';
import { boardColumn, group, issueRow, ready, show } from '../helpers';
import { expect, test } from './clips';

/** Toasts go by themselves; the clip starts clean. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, { timeout: 20_000 });

async function releases(page: Page) {
  await ready(page);
  await show(page, 'releases');
  await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
}

// Priya's question on Monday morning, answered from My work in a few clicks.
test('Releases: is 4.2 going to make it?', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('releases/overview', async () => {
    await clip.caption(
      'Version 4.2 ships soon. Is it going to make it on time?',
    );
    const nav = page.locator(
      '[data-testid="sidebar-nav"][data-nav-id="releases"]',
    );
    await clip.spotlight(nav);
    await clip.caption(
      'The Releases page answers that. Open it from the sidebar on the left.',
    );
    await clip.spotlight(null);
    await clip.click(nav);
    await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
    await clip.caption(
      'Releases lists every fix version in your projects, the soonest first.',
    );
    await clip.caption(
      'Press G, then R, to come back to this page from anywhere.',
    );
    const due = group(page, '4.2').getByTestId('group-header-detail');
    await clip.spotlight(due);
    await clip.caption(
      'Version 4.2 is the current release, the next one to ship.',
      { flash: group(page, '4.2').getByTestId('group-header-title') },
    );
    await clip.caption(
      'Its header says it’s due in 7 working days, and 2 of its 7 issues are done.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click the 4.2 header to see the issues planned for it.',
    );
    await clip.click(group(page, '4.2').getByTestId('group-header-title'));
    await expect(issueRow(page, 'NW-118')).toBeVisible();
    await clip.caption(
      'The issues of 4.2 come from both projects, Northwind and Shipping.',
      { flash: [issueRow(page, 'NW-118'), issueRow(page, 'SHIP-34')] },
    );
    await clip.caption(
      'To read one, click it and press Space. That opens a peek.',
    );
    await clip.click(issueRow(page, 'SHIP-34'));
    await clip.keys('Space');
    await expect(page.getByTestId('issue-panel')).toBeVisible();
    await clip.spotlight(page.getByTestId('issue-panel'));
    await clip.caption(
      'A peek shows the whole issue on the right, without leaving the list.',
    );
    await clip.spotlight(null);
    await clip.caption('Press Escape to close the peek again.');
    await clip.keys('Escape');
    await clip.caption(
      'Five issues still open, with a week left: time to decide what slips.',
    );
  });
});

// Release week, and NW-118 won't be ready: one key moves it on.
test('Releases board: move to the next release', async ({ page, clip }) => {
  await releases(page);
  await clip.record('releases/board', async () => {
    await clip.caption(
      'Release week, and NW-118 won’t be ready in time for version 4.2.',
    );
    await clip.caption(
      'First, show the releases as a board. Press ⌥⌘B to switch.',
    );
    await clip.keys('Mod+Alt+B');
    await expect(page.getByTestId('board-column-title').first()).toBeVisible();
    const header = (release: string) =>
      boardColumn(page, release).getByTestId('board-column-header');
    await clip.caption(
      'On the board, each release is a column, and each issue is a card.',
      { flash: [header('4.2'), header('4.3')] },
    );
    await clip.beat();

    // Select it and peek, so its fix version is in view beside the board.
    const card = (release: string) =>
      boardColumn(page, release).locator(
        '[data-testid="issue-card"][data-issue-key="NW-118"]',
      );
    await clip.spotlight(card('4.2'));
    await clip.caption(
      'Here’s NW-118, the price list error states, in the 4.2 column.',
      { flash: header('4.2') },
    );
    await clip.caption('Click the card to select it.');
    await clip.click(card('4.2'));
    await clip.caption(
      'Then press Space to open NW-118 on the right, without leaving the board.',
    );
    await clip.keys('Space');
    const peek = page.getByTestId('issue-panel');
    await expect(peek).toBeVisible();
    const version = peek.getByTestId('issue-fix-versions').first();
    await expect(version).toContainText('4.2');
    await clip.spotlight(peek);
    await clip.caption(
      'The panel on the right is called a peek. The board stays in view beside it.',
    );
    await clip.spotlight(version);
    await clip.caption(
      'Its fix version, 4.2, is the release it’s planned to ship in.',
      { flash: header('4.2') },
    );
    await clip.spotlight(card('4.2'));

    // The move: the card changes column, the peek its fix version.
    await clip.flash(header('4.3'), { label: 'Next release', hold: true });
    await clip.caption(
      'Version 4.3 is the next release, one column to the right.',
    );
    await clip.caption('Press ⇧→ to move NW-118 to the next release.');
    await clip.keys('Shift+ArrowRight');
    await expect(card('4.3')).toBeVisible();
    await expect(version).toContainText('4.3');
    await clip.flash(null);
    await clip.spotlight(card('4.3'));
    await clip.caption('NW-118 moves into the 4.3 column on the board.', {
      flash: header('4.3'),
    });
    await clip.caption(
      'Its fix version in the peek now says 4.3 too, and Jira gets the same change.',
      { flash: version },
    );
    await clip.spotlight(null);

    // Taken back: both return.
    await clip.caption('Changed your mind? Press ⌘Z to undo the move.');
    await clip.keys('Mod+Z');
    await expect(card('4.2')).toBeVisible();
    await expect(version).toContainText('4.2');
    await clip.spotlight(card('4.2'));
    await clip.caption('NW-118 is back in the 4.2 column on the board.', {
      flash: header('4.2'),
    });
    await clip.caption(
      'And its fix version in the peek says 4.2 again, in Jira as well.',
      { flash: version },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Moving an issue to the next release takes one key, and undoing it another.',
    );
  });
});

// Over the next weeks: where each release lands, and what runs into it.
test('Releases timeline: each release a bar to its day', async ({
  page,
  clip,
}) => {
  await releases(page);
  const bar = (name: string) =>
    page.getByTestId('release-timeline-bar').filter({ hasText: name });
  await clip.record('releases/timeline', async () => {
    await clip.caption(
      'How do the next few releases line up over the coming weeks?',
    );
    await clip.caption(
      'Switch the Releases page to a timeline. Press ⌥⌘T to switch.',
    );
    await clip.keys('Mod+Alt+T');
    await expect(page.getByTestId('epic-timeline')).toBeVisible();
    await clip.caption(
      'On the timeline, each release is a bar that ends on its release day.',
    );
    await clip.beat();
    await clip.spotlight(bar('4.2'));
    await clip.caption(
      'Version 4.2 is the current release, the next one to ship.',
    );
    await clip.spotlight(bar('4.3'));
    await clip.caption('Version 4.3 is the next release, about six weeks out.');
    await clip.spotlight(null);
    await clip.caption('Click the 4.2 row to see the issues planned for it.');
    await clip.click(group(page, '4.2').getByTestId('group-header-title'));
    const row = page.locator(
      '[data-testid="timeline-row"][data-issue-key="NW-118"]',
    );
    await expect(row.getByTestId('timeline-row-bar')).toBeVisible();
    await clip.caption(
      'Each issue in 4.2 gets a bar too, from its start to its due date.',
    );
    await clip.beat();
    await clip.spotlight(row.getByTestId('timeline-row-bar'));
    await clip.caption('NW-118 is still in progress, and it’s due today.');
    await clip.spotlight(null);
    await clip.caption(
      'Every release on one timeline, with the work still running into each.',
    );
  });
});

// When exactly does each release go out? On a calendar, a click from it.
test('Releases calendar: each release on its day', async ({ page, clip }) => {
  await releases(page);
  const chip = page.locator(
    '[data-testid="release-chip"][data-release="4.2"][data-role="current"]',
  );
  await clip.record('releases/calendar', async () => {
    await clip.caption('Which day does each release actually go out?');
    await clip.caption('Switch the Releases page to its calendar view.');
    await clip.click(page.getByTestId('view-mode-switch-calendar'));
    await expect(page.getByTestId('issue-calendar')).toBeVisible();
    await clip.caption(
      'On the calendar, each release sits on the day it ships.',
    );
    await clip.beat();
    if ((await chip.count()) === 0) {
      await clip.caption(
        'Version 4.2 ships a little later, so move the calendar forward.',
      );
      await clip.click(page.getByTestId('week-header-next'));
    }
    await expect(chip).toBeVisible();
    await clip.spotlight(chip);
    await clip.caption(
      'Here’s version 4.2, the current release, on its release day.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click the release to open its own page, in a tab of its own.',
    );
    await clip.click(chip);
    await expect(page.getByTestId('epic-title')).toHaveText('4.2');
    await clip.caption('Version 4.2’s page lists everything planned for it.', {
      flash: page.getByTestId('epic-title'),
    });
    await clip.beat();
    await clip.caption(
      'Every release day at a glance, each one a click away from its work.',
    );
  });
});

// What's left in 4.2, and what has to slip, on the release's own page.
test('A release’s page: what still stands, moved on', async ({
  page,
  clip,
}) => {
  await releases(page);
  await clip.record('releases/release-page', async () => {
    await clip.caption(
      'What’s left in version 4.2, and what has to slip to the next release?',
    );
    const open = group(page, '4.2').getByTestId('group-header-open');
    await clip.spotlight(open);
    await clip.caption(
      'Each release has a page of its own. The arrow on 4.2’s header opens it.',
    );
    await clip.spotlight(null);
    await clip.click(open);
    await expect(page.getByTestId('epic-title')).toHaveText('4.2');
    await expect(group(page, 'Still open')).toBeVisible();
    await clip.beat();
    await clip.spotlight(page.getByTestId('epic-summary'));
    await clip.caption(
      'The line at the top covers both projects, and says how much is still open.',
    );
    await clip.spotlight(group(page, 'Still open'));
    await clip.caption(
      'The Still open group comes first, since those issues could hold 4.2 up.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'NW-118 won’t be ready in time, so click it to select it.',
    );
    await clip.click(issueRow(page, 'NW-118'));
    await clip.caption(
      'Press ⌥⌘V to move NW-118 to the next release, version 4.3.',
    );
    await clip.keys('Mod+Alt+V');
    await expect(issueRow(page, 'NW-118')).toHaveCount(0);
    await clip.beat();
    await clip.caption(
      'NW-118 is planned for 4.3 now, and 4.2 has one issue fewer.',
      { flash: page.getByTestId('epic-summary') },
    );
    await clip.caption(
      'Slipping an issue takes one shortcut, and ⌘Z undoes it if you change your mind.',
    );
  });
});

// 4.2 ships soon and needs its notes: drafted from the issues, reworded,
// copied.
test('A release’s notes: drafted, reworded, copied', async ({ page, clip }) => {
  await releases(page);
  await group(page, '4.2').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await toastsGone(page);
  const line = page.locator(
    '[data-testid="release-note-line"][data-issue-key="SHIP-34"]',
  );
  await clip.record('releases/notes', async () => {
    await clip.caption(
      'Version 4.2 needs release notes, to tell people what changed.',
    );
    const notes = page.getByTestId('button-releases-show-notes');
    await clip.spotlight(notes);
    await clip.caption('On the release’s page, click Notes in the toolbar.');
    await clip.spotlight(null);
    await clip.click(notes);
    await expect(line).toBeVisible();
    await clip.caption(
      'Relay drafts the notes for you from 4.2’s issues, grouped by epic.',
    );
    await clip.beat();
    await clip.spotlight(line);
    await clip.caption(
      'Each line starts as an issue’s summary, which is written for engineers.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'To reword a line, click it and press Enter, then type the new words.',
    );
    await clip.click(line);
    await clip.keys('Enter');
    const field = page.locator(
      '[data-testid="release-note-edit"][data-issue-key="SHIP-34"]',
    );
    await field.fill('');
    await clip.type('Orders ship from two warehouses');
    await clip.keys('Enter');
    await expect(line).toHaveAttribute('data-edited', 'true');
    await clip.spotlight(line);
    await clip.caption(
      'The new words are kept on your computer. Jira keeps the issue’s summary.',
    );
    await clip.spotlight(null);
    await clip.caption('Press ⇧⌥⌘L to copy all the notes as Markdown.');
    await clip.keys('Mod+Alt+Shift+L');
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Copied the notes',
    );
    await clip.caption(
      'Release notes ready to paste, without retyping a single summary.',
    );
  });
});
