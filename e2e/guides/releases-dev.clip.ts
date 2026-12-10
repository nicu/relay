// Alex's release week (docs/plans/docs-tutorials.md › Personas): a developer
// whose work goes into 4.2: which of it is in, a fix that has to go in,
// finishing, and the line in the notes. The clips of
// website/guide/releases-dev-tutorial.mdx, one test each. The demo
// (src/main/demo/seed.ts): Alex has NW-112 (in review), NW-118 and NW-204
// (in progress) in 4.2, and the bug NW-221 in no release.

import type { Page } from '@playwright/test';
import { group, issueRow, ready, run, show, toast } from '../helpers';
import { expect, test } from './clips';

/** A row of the menu that's open, by its id's words (`4-2`, `grouping`). */
const item = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

/** Toasts go by themselves; the clip starts clean. */
const toastsGone = (page: Page) =>
  expect(toast(page)).toHaveCount(0, { timeout: 20_000 });

/** A view's grouping, set before a clip that doesn't show setting it. */
const groupBy = (page: Page, view: string, grouping: 'release') =>
  run(page, 'issues.setDisplay', { view, change: { grouping } });

/** Opens 4.2's page from the Releases page, its rows in view. */
async function release42(page: Page) {
  await show(page, 'releases');
  await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
  await group(page, '4.2').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
}

// Monday: which of Alex's work ships in 4.2, and how long is left?
test('Your part of a release: what is in it', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('releases/dev-which-release', async () => {
    await clip.caption(
      'Alex is a developer, and version 4.2 ships soon. Which of Alex’s issues are in it?',
    );
    await clip.caption(
      'My work lists the issues assigned to you. Click View to arrange them.',
      { flash: page.getByTestId('issue-view-controls-display') },
    );
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.caption('Group them by Release, the fix version in Jira.', {
      flash: item(page, 'grouping'),
    });
    await clip.point(item(page, 'grouping'));
    await expect(item(page, 'release')).toBeVisible();
    await clip.click(item(page, 'release'));
    await clip.keys('Escape');
    await expect(group(page, '4.2')).toBeVisible();
    await clip.spotlight(group(page, '4.2'));
    await clip.caption(
      'The 4.2 group holds the three of them that ship in it.',
      { flash: [issueRow(page, 'NW-112'), issueRow(page, 'NW-118')] },
    );
    await clip.spotlight(group(page, '4.2').getByTestId('group-header-detail'));
    await clip.caption(
      'Its header says when 4.2 is due, and how many working days are left.',
    );
    await clip.spotlight(group(page, 'No release'));
    await clip.caption(
      'No release holds the ones not planned for any version yet.',
    );
    await clip.spotlight(null);
    const open = group(page, '4.2').getByTestId('group-header-open');
    await clip.caption(
      'The arrow on the 4.2 header opens the release’s own page.',
      { flash: open },
    );
    await clip.click(open);
    await expect(page.getByTestId('epic-title')).toHaveText('4.2');
    await clip.spotlight(page.getByTestId('epic-summary'));
    await clip.caption(
      'Everyone’s 4.2 work is here, across both projects, and how much is still open.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'One grouping answers “what of mine ships, and when?”, and Relay keeps it.',
    );
  });
});

// A bug that has to ship with 4.2: given the release from My work.
test('Your part of a release: a fix that has to go in', async ({
  page,
  clip,
}) => {
  await ready(page);
  await groupBy(page, 'my-work', 'release');
  await show(page, 'myWork');
  await expect(group(page, 'No release')).toBeVisible();
  await clip.record('releases/dev-add', async () => {
    await clip.caption(
      'NW-221, invoice totals off by a cent, has to be fixed before 4.2 ships.',
      { flash: issueRow(page, 'NW-221') },
    );
    await clip.caption(
      'It’s in No release, so nobody expects it in 4.2. Click it to select it.',
      { flash: group(page, 'No release').getByTestId('group-header-title') },
    );
    await clip.click(issueRow(page, 'NW-221'));
    await clip.caption(
      'Press ⌘K for the command palette and type “fix version”.',
    );
    await clip.keys('Mod+K');
    await expect(page.getByTestId('command-palette-chip')).toContainText(
      'NW-221',
    );
    await clip.type('fix version');
    const change = page.locator(
      '[data-testid="palette-item"][data-item-id$="issues.changeFixVersions"]',
    );
    await expect(change).toBeVisible();
    await clip.spotlight(change);
    await clip.caption('Change fix version is the command. Click it.');
    await clip.spotlight(null);
    await clip.click(change);
    await expect(item(page, '4-2')).toBeVisible();
    await clip.caption(
      'A checklist of the project’s versions opens. Tick 4.2.',
      { flash: item(page, '4-2') },
    );
    await clip.click(item(page, '4-2'));
    await clip.keys('Escape');
    await expect(issueRow(page, 'NW-221')).toBeVisible();
    await clip.beat();
    await clip.spotlight(issueRow(page, 'NW-221'));
    await clip.caption(
      'NW-221 moves into the 4.2 group, and Jira gets the new fix version.',
      { flash: group(page, '4.2').getByTestId('group-header-title') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'On 4.2’s page it’s Not started, for everyone to see. ⌘Z takes it out again.',
    );
  });
});

// NW-118 is finished: done on the release's page, and 4.2 a step closer.
test('Your part of a release: done counts', async ({ page, clip }) => {
  await ready(page);
  await release42(page);
  await toastsGone(page);
  const count = page.getByTestId('issue-filter-bar-count');
  const summary = page.getByTestId('epic-summary');
  await clip.record('releases/dev-finish', async () => {
    await clip.caption(
      'Alex just finished NW-118, the price list error states, and opens 4.2’s page.',
    );
    await clip.caption(
      'The page lists everyone’s issues. Click one, then press ⌥M for only yours.',
    );
    await clip.click(issueRow(page, 'NW-118'));
    await clip.keys('Alt+M');
    await expect(count).toHaveText('3 of 7 issues');
    await clip.spotlight(count);
    await clip.caption('Three of the release’s seven issues are Alex’s.');
    await clip.spotlight(summary);
    await clip.caption(
      'The line at the top counts how many of 4.2’s issues are done so far.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'NW-118 is still selected. Press S to change its status.',
      {
        flash: issueRow(page, 'NW-118'),
      },
    );
    await clip.keys('s');
    await expect(item(page, 'done')).toBeVisible();
    await clip.caption('Type “done” and press ↵.', {
      flash: item(page, 'done'),
    });
    await clip.type('done');
    await clip.keys('Enter');
    await expect(toast(page)).toHaveText('Moved NW-118 to Done');
    await expect(summary).toContainText('3 done');
    await clip.spotlight(summary);
    await clip.caption(
      'NW-118 is done in Jira, and 4.2’s count goes from two done to three.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Whoever watches the release sees it at once, without asking Alex.',
    );
  });
});

// Release notes are written for users: Alex rewords that line.
test('Your part of a release: your line in the notes', async ({
  page,
  clip,
}) => {
  await ready(page);
  await release42(page);
  await toastsGone(page);
  const line = page.locator(
    '[data-testid="release-note-line"][data-issue-key="NW-118"]',
  );
  await clip.record('releases/dev-note', async () => {
    await clip.caption(
      'The notes for 4.2 will say what changed. Alex knows that part best.',
    );
    const notes = page.getByTestId('button-releases-show-notes');
    await clip.caption('On 4.2’s page, click Notes in the toolbar.', {
      flash: notes,
    });
    await clip.click(notes);
    await expect(line).toBeVisible();
    await clip.spotlight(line);
    await clip.caption(
      'Alex’s line is NW-118’s summary, “Price list error states”: words for engineers.',
    );
    await clip.spotlight(null);
    await clip.caption('Click it and press Enter to reword it for users.');
    await clip.click(line);
    await clip.keys('Enter');
    const field = page.locator(
      '[data-testid="release-note-edit"][data-issue-key="NW-118"]',
    );
    await field.fill('');
    await clip.type('Clear messages when a price list has bad codes');
    await clip.keys('Enter');
    await expect(line).toHaveAttribute('data-edited', 'true');
    await clip.spotlight(line);
    await clip.caption(
      'The new words are kept for the notes. The issue keeps its summary in Jira.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Whoever copies the notes gets Alex’s words, without having to ask.',
    );
  });
});
