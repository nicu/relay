// Theo's day on issues (docs/plans/docs-tutorials.md › Personas): a tech
// lead who triages, unblocks and updates issues all day. Each clip is a small
// story that stands alone: his need, how he does it, what it means. The clips
// of website/guide/issue-tutorial.mdx, one test each, so one that breaks
// leaves the others made. The demo (src/main/demo/seed.ts): NW-118 is In
// Progress with PR #44 and Priya's question; NW-121 is due today, still To
// Do; NW-250 is a supplier bug with no epic; NW-112 holds Priya's "Design is
// final" comment and is named by NW-221's description; NW-204 blocks Tom's
// NW-212.

import type { Page } from '@playwright/test';
import {
  issueAssignee,
  issueHead,
  issuePriority,
  issueRow,
  issueStatus,
  openIssue,
  ready,
  show,
  toast,
} from '../helpers';
import { expect, test } from './clips';

/** Toasts go by themselves; the next clip starts clean. */
const toastsGone = (page: Page) =>
  expect(toast(page)).toHaveCount(0, { timeout: 20_000 });

/** My work's row in the sidebar. */
const myWorkNav = (page: Page) =>
  page.locator('[data-testid="sidebar-nav"][data-nav-id="my-work"]');

/** A row of the menu that's open, by its id's words (`in-review`). */
const item = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

/** An issue row in an issue menu (a picker of issues), by its key. */
const issueItem = (page: Page, key: string) =>
  page.locator(`[data-testid="menu-item-issue"][data-issue-key="${key}"]`);

/** A small PNG drawn in the window: a card form with an error, in `tone`. */
const drawnPng = async (page: Page, tone: string) =>
  Buffer.from(
    await page.evaluate(async (tone) => {
      const canvas = new OffscreenCanvas(640, 400);
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no 2d context');
      g.fillStyle = '#f4f5f7';
      g.fillRect(0, 0, 640, 400);
      g.fillStyle = '#ffffff';
      g.fillRect(120, 70, 400, 260);
      g.fillStyle = '#1f2328';
      g.font = 'bold 22px sans-serif';
      g.fillText('Price list', 150, 115);
      g.fillStyle = '#e9ebee';
      g.fillRect(150, 140, 340, 40);
      g.fillStyle = tone;
      g.font = '16px sans-serif';
      g.fillText('Product code not found.', 150, 220);
      g.fillRect(150, 285, 340, 30);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }, tone),
    'base64',
  );

// Theo checks where his issues stand without leaving My work.
test('peek, then open', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('issue/peek-open', async () => {
    await clip.caption(
      'This is My work, the list of every Jira issue assigned to you.',
      { flash: myWorkNav(page), label: 'My work' },
    );
    await clip.caption(
      'You want to see where NW-118 stands, without losing your place in the list.',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption(
      'Click its row, then press Space to open the issue in a panel beside the list.',
    );
    await clip.click(issueRow(page, 'NW-118'));
    await clip.keys('Space');
    await expect(issueHead(page)).toBeVisible();
    await clip.caption(
      'That panel is called a peek: the issue on the right, your list still beside it.',
      { flash: page.getByTestId('issue-panel'), label: 'Peek' },
    );
    await clip.spotlight(issueHead(page));
    await clip.caption(
      'The small labels under its title, called chips, show its status, assignee and priority.',
      {
        flash: [issueStatus(page), issueAssignee(page), issuePriority(page)],
      },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press the down arrow, and the peek moves on to the next issue in the list.',
    );
    // One step: NW-204, the last row of its group (a second would land on
    // the next group's header, where Enter folds the group).
    await clip.keys('ArrowDown');
    await expect(page.getByTestId('issue-title')).toHaveText(
      'Shipment ETA on the order page',
    );
    await clip.beat();
    await clip.caption(
      'Found the one you need? Press Enter to open it on its own page.',
    );
    await clip.keys('Enter');
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-204');
    await expect(page.getByTestId('issue-rail')).toBeVisible();
    await clip.caption(
      'The full issue page, with its links and code work in the column on the right.',
      { flash: page.getByTestId('issue-rail') },
    );
    await clip.caption(
      'Two issues checked from the list, and only the one you needed opened.',
    );
  });
});

// NW-121 is due today and nobody has started it.
test('status, priority and assignee from the keyboard', async ({
  page,
  clip,
}) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('issue/change-fields', async () => {
    await clip.caption(
      'Issue NW-121 is due today, and its status is still To Do.',
      {
        flash: issueRow(page, 'NW-121').getByTestId('issue-row-status'),
        label: 'To Do',
      },
    );
    await clip.caption(
      'You can change it straight from the list, without opening a form.',
    );
    await clip.click(issueRow(page, 'NW-121'));
    await clip.caption(
      'With its row selected, press S to change the status, then pick In Progress.',
    );
    await clip.keys('s');
    await expect(item(page, 'in-progress')).toBeVisible();
    await clip.flash(item(page, 'in-progress'));
    await clip.click(item(page, 'in-progress'));
    await expect(toast(page).first()).toContainText('NW-121');
    await clip.beat();
    await clip.caption(
      'Next, press P to change its priority, type High, then press Enter.',
    );
    await clip.keys('p');
    await clip.type('high');
    await clip.keys('Enter');
    await expect(toast(page).first()).toContainText(
      'Changed the priority of NW-121',
    );
    await clip.spotlight(issueRow(page, 'NW-121'));
    await clip.caption(
      'The issue is now In Progress and High, and Relay sends both changes to Jira.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Two quick keys from the list did it, with no form to fill in.',
    );
  });
});

// Priya asked Theo, in a comment, to check the copy with design.
test('comment, and reply under one', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const theirs = page
    .getByTestId('comment')
    .filter({ hasNot: page.getByTestId('comment-author').getByText('You') })
    .first();
  await clip.record('issue/comment', async () => {
    await clip.spotlight(theirs);
    await clip.caption(
      'In a comment on NW-118, Priya asks you to check some error wording with design.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'She needs an answer before Friday, so you reply right under her comment.',
    );
    await clip.spotlight(null);
    await clip.point(theirs);
    await clip.caption(
      'Click Reply on her comment to answer in the same thread.',
      { flash: theirs.getByTestId('comment-reply') },
    );
    await clip.click(theirs.getByTestId('comment-reply'));
    const box = theirs.getByTestId('issue-reply');
    await expect(box.getByTestId('editor-reply')).toBeFocused();
    await clip.type('Checked with design, the copy is final.');
    await clip.click(box.getByTestId('issue-reply-send'));
    const mine = page
      .getByTestId('comment')
      .filter({ hasText: 'Checked with design, the copy is final.' })
      .last();
    await expect(mine).toBeVisible();
    await clip.spotlight(mine);
    await clip.caption(
      'Your reply shows at once, with a small mark until Jira has saved it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Answered where she asked, and the reply mentions Priya, so Jira tells her.',
    );
  });
});

// NW-250, a supplier bug, belongs in the Supplier portal epic.
test('the chips under the title', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-250').click();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('issue-panel')).toBeVisible();
  await expect(page.getByTestId('issue-epic')).toHaveCount(0);
  await clip.record('issue/chips', async () => {
    await clip.caption(
      'NW-250, a supplier bug, is open in a panel beside your list of issues.',
      { flash: page.getByTestId('issue-panel') },
    );
    await clip.spotlight(issueHead(page));
    await clip.caption(
      'It isn’t in any epic yet, so anyone following the Supplier portal epic misses it.',
    );
    await clip.caption(
      'Each small label under the title, called a chip, opens a menu to change that field.',
    );
    await clip.spotlight(null);
    await clip.spotlight(page.getByTestId('issue-more-fields'));
    await clip.caption(
      'There’s no epic chip yet, so open the dots chip: it holds every other field.',
    );
    await clip.spotlight(null);
    await clip.click(page.getByTestId('issue-more-fields'));
    await clip.caption('Choose Epic, then pick Supplier portal.', {
      flash: item(page, 'epic'),
    });
    // A click on Epic opens its list of epics, wherever the pointer passed
    // on its way (a hover alone left another row's submenu open).
    await clip.click(item(page, 'epic'));
    await expect(issueItem(page, 'NW-100')).toBeVisible();
    await clip.click(issueItem(page, 'NW-100'));
    await expect(page.getByTestId('issue-epic')).toContainText(
      'Supplier portal',
    );
    await clip.spotlight(page.getByTestId('issue-epic'));
    await clip.caption(
      'The bug is in the Supplier portal epic now, with a chip of its own.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Any field of an issue is two clicks away, right under its title.',
    );
  });
});

// Is NW-118's pull request moving? Its rail says, from what GitHub told Jira.
test('Development: branches, pull requests, checks', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const development = page.getByTestId('issue-development');
  const row = (kind: string) =>
    development.locator(`[data-testid="dev-row"][data-kind="${kind}"]`);
  await expect(row('pull-request')).toContainText('#44');
  await clip.record('issue/development', async () => {
    await clip.caption(
      'Has anyone reviewed the pull request for issue NW-118 yet?',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.spotlight(development);
    await clip.caption(
      'The Development section, beside the issue, shows what GitHub has told Jira about its code.',
    );
    await clip.spotlight(row('pull-request'));
    await clip.caption('Pull request 44 is still open, waiting for a review.');
    await clip.spotlight(row('commits'));
    await clip.caption(
      'Its branch has two commits, the latest from five hours ago.',
    );
    await clip.spotlight(row('checks'));
    await clip.caption('And its automated checks have all passed.');
    await clip.spotlight(null);
    await clip.caption(
      'The code is ready and waiting, so it’s time to nudge the reviewer.',
    );
  });
});

// Theo starts on NW-121 and needs a branch for it.
test('copy a branch name', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('issue/copy-branch', async () => {
    await clip.caption(
      'You’re starting work on NW-121, and need a git branch named after it.',
      { flash: issueRow(page, 'NW-121') },
    );
    await clip.caption('Right-click the issue’s row to open its menu.');
    await clip.click(issueRow(page, 'NW-121'), { button: 'right' });
    await clip.caption('The menu has Copy branch name: choose it.', {
      flash: item(page, 'issues-copy-branch-name'),
    });
    await clip.click(item(page, 'issues-copy-branch-name'));
    await expect(toast(page).first()).toContainText('Copied');
    await clip.spotlight(toast(page).first());
    await clip.caption(
      'Copied. The name follows the branch pattern you set in Settings.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Paste it into git: the issue key in the name links your work back to NW-121.',
    );
  });
});

// NW-118 can't finish before the lead times page, NW-121.
test('link a blocker', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await clip.record('issue/link', async () => {
    await clip.caption(
      'NW-118 can’t be finished until NW-121, the lead times page, is done.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'A link tells everyone, here and in Jira. Click Link to issue, or press ⌘L.',
      { flash: page.getByTestId('issue-related-link-to-issue') },
    );
    await clip.click(page.getByTestId('issue-related-link-to-issue'));
    await clip.caption(
      'First choose how they relate: NW-118 is blocked by the other issue.',
      { flash: item(page, 'blocked-by') },
    );
    await clip.click(item(page, 'blocked-by'));
    await clip.caption('Then choose the issue it waits on, NW-121.', {
      flash: issueItem(page, 'NW-121'),
    });
    await clip.click(issueItem(page, 'NW-121'));
    const group = page.locator(
      '[data-testid="related-group"][data-group="Blocked by"]',
    );
    await expect(group).toBeVisible();
    await clip.spotlight(group);
    await clip.caption(
      'Linked work now lists NW-121 under Blocked by, and Jira has the link too.',
    );
    await clip.spotlight(null);
    await clip.caption('Now everyone can see what NW-118 is waiting on.');
  });
});

// Design needs to see the error state Theo sees.
test('attach files, then the image viewer', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const red = await drawnPng(page, '#c62828');
  const blue = await drawnPng(page, '#2f6fde');
  const tile = (name: string) =>
    page.getByTestId('issue-attachment').filter({ hasText: name });

  await clip.record('issue/attach', async () => {
    await clip.caption(
      'Design needs to see the error screen on NW-118, before and after your fix.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'Open the ⋯ at the top and choose Attach file, or press ⇧⌘U. Dropping files works too.',
      { flash: page.getByTestId('issue-header-more') },
    );
    const chooser = page.waitForEvent('filechooser');
    await clip.click(page.getByTestId('issue-header-more'));
    await clip.click(page.getByTestId('menu-item-attach-file'));
    await (
      await chooser
    ).setFiles([
      { name: 'card-error.png', mimeType: 'image/png', buffer: red },
      { name: 'card-fixed.png', mimeType: 'image/png', buffer: blue },
    ]);
    await expect(tile('card-error.png')).toBeVisible();
    await expect(tile('card-fixed.png')).toBeVisible();
    await clip.spotlight(tile('card-error.png'));
    await clip.caption(
      'Both screenshots are attached to the issue now, for the whole team to see.',
      { flash: tile('card-fixed.png') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Relay keeps a copy on your computer too, so they open even offline.',
    );
  });
  await toastsGone(page);

  await clip.record('issue/image-viewer', async () => {
    await clip.caption(
      'Is the error message in this screenshot, card-error, easy to read?',
      { flash: tile('card-error.png') },
    );
    await clip.caption('Click the screenshot to look at it closely.');
    await clip.click(tile('card-error.png'));
    const viewer = page.getByTestId('viewer');
    await expect(viewer).toBeVisible();
    await clip.caption(
      'It opens in a viewer over the window, with no download needed.',
    );
    await clip.caption('Press 1 to see the image at its actual size.');
    await clip.keys('1');
    await clip.beat();
    await clip.caption('Press 0 to fit it back into the window.');
    await clip.keys('0');
    await clip.beat();
    await clip.caption(
      'The right arrow moves on to the issue’s next image, card-fixed.',
    );
    await clip.keys('ArrowRight');
    await clip.beat();
    await clip.caption('Press Escape to close the viewer.');
    await clip.keys('Escape');
    await expect(viewer).toHaveCount(0);
    await clip.caption(
      'Every image on the issue checked, and nothing downloaded.',
    );
  });
});

// NW-118 is finished; Jira's Done screen wants more than a click.
test('a move that needs fields asks once', async ({ page, clip, jira }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  // Done's screen asks for a root cause, and time.
  jira.screen('10002', {
    customfield_10060: {
      required: true,
      name: 'Root cause',
      schema: {
        type: 'string',
        custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
      },
    },
    worklog: {
      required: true,
      name: 'Log Work',
      schema: { type: 'array', items: 'worklog', system: 'worklog' },
    },
  });
  await clip.record('issue/move-dialog', async () => {
    await clip.caption(
      'The work on NW-118 is finished, so it’s time to close it.',
      {
        flash: page.getByTestId('issue-header-key'),
      },
    );
    await clip.caption(
      'Click the status chip under the title, then choose Done.',
      { flash: issueStatus(page) },
    );
    await clip.click(issueStatus(page));
    await clip.flash(item(page, 'done'));
    await clip.click(item(page, 'done'));
    const dialog = page.getByTestId('move-issue');
    await expect(dialog).toBeVisible();
    await clip.spotlight(dialog);
    await clip.caption(
      'Your Jira wants two things to close an issue: a root cause and the time spent.',
    );
    await clip.caption(
      'Relay asks for both in one dialog, before anything is sent.',
    );
    await clip.spotlight(null);
    await clip.click(
      dialog.locator(
        '[data-testid="move-issue-field"][data-field-id="customfield_10060"]',
      ),
    );
    await clip.type('Copy was out of date');
    await clip.click(dialog.getByTestId('worklog-fields-duration'));
    await clip.type('1h 30m');
    await clip.click(dialog.getByTestId('move-issue-submit'));
    await expect(issueStatus(page)).toHaveText('Done');
    await clip.spotlight(issueStatus(page));
    await clip.caption(
      'NW-118 is Done, with its root cause saved and your time logged.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'One dialog and one trip to Jira, instead of a second form afterwards.',
    );
  });
});

// Is anyone waiting on Theo? My work's rows say.
test('the blocks banner', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('issue/blocks', async () => {
    await clip.caption('Is anyone stuck, waiting for you to finish something?');
    await clip.caption(
      'My work, the list of issues assigned to you, shows it on their rows.',
      { flash: myWorkNav(page), label: 'My work' },
    );
    const row = issueRow(page, 'NW-204');
    await clip.spotlight(row.getByTestId('issue-row-blocking'));
    await clip.caption(
      'The red label on NW-204 means someone else’s issue is waiting on it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click its row and press Space to open it in a panel beside the list.',
    );
    await clip.click(row);
    await clip.keys('Space');
    const reason = page.getByTestId('issue-reason-rule-text');
    await expect(reason).toBeVisible();
    await clip.spotlight(reason);
    await clip.caption(
      'The banner at the top says who: Tom’s issue, NW-212, is waiting on NW-204.',
    );
    await clip.spotlight(null);
    await clip.caption('Finish NW-204 first, and Tom can get moving again.');
  });
});

// A bug report names NW-112 without linking it.
test('connections: issues that mention this one', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  const connections = page
    .getByTestId('issue-rail')
    .getByTestId('issue-connections');
  const row = connections.locator(
    '[data-testid="related-row"][data-issue-key="NW-221"]',
  );
  await clip.record('issue/connections', async () => {
    await clip.caption(
      'Is any other issue talking about NW-112, the supplier price list import?',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.spotlight(connections);
    await clip.caption(
      'Connections lists the issues that mention NW-112, but aren’t linked to it in Jira.',
    );
    await clip.spotlight(null);
    await clip.click(connections.getByTestId('issue-connections-fold'));
    await clip.click(row.getByTestId('related-row-fold'));
    const mention = connections.getByTestId('mention-row').first();
    await expect(mention).toBeVisible();
    await clip.spotlight(mention);
    await clip.caption(
      'NW-221, a bug where invoice totals are off by a cent, names the NW-112 import.',
    );
    await clip.spotlight(null);
    await clip.point(row);
    await clip.caption(
      'Click Link to turn that mention into a real Jira link.',
      {
        flash: row.getByTestId('related-row-link'),
      },
    );
    await clip.click(row.getByTestId('related-row-link'));
    await expect(row).toHaveCount(0);
    const linked = page
      .getByTestId('issue-rail')
      .getByTestId('issue-related')
      .locator('[data-testid="related-row"][data-issue-key="NW-221"]');
    await expect(linked).toBeVisible();
    await clip.spotlight(linked);
    await clip.caption('NW-221 now sits in Linked work, on both issues.', {
      flash: page.getByTestId('issue-rail').getByTestId('issue-related'),
      label: 'Linked work',
    });
    await clip.spotlight(null);
    await clip.caption(
      'The bug is tied to its cause before anyone had to go looking.',
    );
  });
});

// Priya settled the design in a comment; Theo keeps it findable.
test('record a comment as a decision', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  const theirs = page
    .getByTestId('comment')
    .filter({ hasText: 'Design is final' });
  await clip.record('issue/decision', async () => {
    await clip.spotlight(theirs);
    await clip.caption(
      'In a comment on NW-112, Priya settles a question: the design is final.',
    );
    await clip.caption(
      'A decision buried in a comment is easy to lose, so you record it.',
    );
    await clip.spotlight(null);
    await clip.point(theirs);
    await clip.click(theirs.getByTestId('comment-menu'));
    await clip.caption(
      'Open the comment’s menu and choose Record as decision.',
      { flash: item(page, 'decisions-record') },
    );
    await clip.click(item(page, 'decisions-record'));
    const dialog = page.getByTestId('decision-dialog');
    await expect(dialog).toBeVisible();
    await clip.spotlight(page.getByTestId('decision-about'));
    await clip.caption(
      'The decision keeps who made it, on which issue, and when.',
    );
    await clip.spotlight(null);
    await clip.caption('Click Save to keep the decision.', {
      flash: page.getByTestId('decision-save'),
    });
    await clip.click(page.getByTestId('decision-save'));
    await expect(dialog).toHaveCount(0);
    await expect(toast(page).first()).toContainText('Recorded');
    await clip.caption(
      'Recorded in Relay, so the decision is easy to find again later.',
    );
  });
});

// Two quick changes on the wrong issue, taken back.
test('undo anything', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await clip.record('issue/undo', async () => {
    await clip.caption(
      'Say you change the status and priority of NW-118, but it was the wrong issue.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.click(issueStatus(page));
    await clip.click(item(page, 'in-review'));
    await expect(issueStatus(page)).toHaveText('In Review');
    await clip.click(issuePriority(page));
    await clip.click(item(page, 'low'));
    await expect(issuePriority(page)).toHaveText('Low');
    await clip.caption(
      'It’s now In Review with Low priority, and neither change was meant.',
      { flash: [issueStatus(page), issuePriority(page)] },
    );
    await clip.caption(
      'Press ⌘Z to undo the last change you made, the priority.',
    );
    await clip.keys('Mod+Z');
    await expect(issuePriority(page)).not.toHaveText('Low');
    await clip.spotlight(issuePriority(page));
    await clip.beat();
    await clip.spotlight(null);
    await clip.caption('Press ⌘Z once more, and the status goes back too.');
    await clip.keys('Mod+Z');
    await expect(issueStatus(page)).toHaveText('In Progress');
    await clip.spotlight(issueStatus(page));
    await clip.caption('NW-118 is In Progress again, as if nothing happened.');
    await clip.spotlight(null);
    await clip.caption(
      'Every change in Relay is one step you can take back with ⌘Z.',
    );
  });
});
