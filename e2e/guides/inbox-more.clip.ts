// More of Sam the tester's Inbox (docs/plans/docs-tutorials.md › Personas),
// beside inbox.clip.ts: an item opening at what put it there, grouped by
// issue, unread from a change on, what notifies, and the rules' quieter
// tools: Notify me when…, Re-check Inbox and a rule's heads-up. Clips for
// website/guide/inbox-tutorial.mdx, each a small story that stands alone.
// One test per clip, so one that breaks leaves the others made.

import type { Page } from '@playwright/test';
import { inboxRow, issueRow, ready, show } from '../helpers';
import { expect, test } from './clips';

const rule = (page: Page, name: string) =>
  page.locator(`[data-testid="rule-row"][data-rule-name="${name}"]`);

/** A row of the menu that's open, by its words. */
const row = (page: Page, words: string | RegExp) =>
  page
    .locator('[data-testid^="menu-item-"]')
    .filter({ hasText: words })
    .first();

/** The sidebar's Inbox row. */
const inboxNav = (page: Page) =>
  page.locator('[data-testid="sidebar-nav"][data-nav-id="inbox"]');

/** A row of a Settings page, by its id (`notifications.notifyFor`). */
const settingRow = (page: Page, id: string) =>
  page.locator(`[data-setting-row="${id}"]`);

const section = (page: Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);

/** Inbox with another item open, so the clip's own click is what shows. */
async function inboxCalm(page: Page) {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
}

test('an item opens at what put it there', async ({ page, clip }) => {
  await inboxCalm(page);
  await clip.record('inbox/opens-at-cause', async () => {
    await clip.caption(
      'Inbox lists only the Jira changes your rules say need you. So why is NW-118 there?',
      { flash: inboxRow(page, 'NW-118') },
    );
    await clip.click(inboxRow(page, 'NW-118'));
    const reason = page.getByTestId('issue-reason-rule-text');
    await expect(reason).toHaveText('Here because: Mentioned you');
    await clip.spotlight(reason);
    await clip.caption(
      'The note at the top says why: the rule called Mentioned me sent it.',
    );
    const mention = page
      .getByTestId('comment')
      .filter({ hasText: 'can you check the unknown-product copy' });
    await expect(mention).toBeVisible();
    await clip.spotlight(mention);
    await clip.caption(
      'Right below is Priya’s comment itself, asking you to check something before Friday.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'No digging through the thread: each item opens at the reason it’s there.',
    );
  });
});

test('grouped by issue', async ({ page, clip }) => {
  await inboxCalm(page);
  const keys = page
    .getByTestId('window-frame-main')
    .getByTestId('inbox-group-issue-key');
  await clip.record('inbox/group-by-issue', async () => {
    await clip.caption(
      'Inbox lists the Jira changes your rules say need you. Some issues collect several.',
    );
    await clip.caption(
      'To go through them one issue at a time, open the View menu.',
      { flash: page.getByTestId('list-page-header-menu') },
    );
    await clip.click(page.getByTestId('list-page-header-menu'));
    await clip.caption('Choose Grouping, then Issue.', {
      flash: page.getByTestId('menu-item-grouping'),
    });
    await clip.point(page.getByTestId('menu-item-grouping'));
    await clip.click(page.getByTestId('menu-item-issue'));
    await expect(keys.first()).toBeVisible();
    await clip.spotlight(keys.first());
    await clip.caption(
      'Now each issue gets a header, with everything that happened on it underneath.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Each issue shows once, so nothing that happened on it slips by.',
    );
  });
});

test('unread from a change on', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  const unread = inboxRow(page, 'NW-118').getByTestId('inbox-item-unread');
  await expect(unread).toHaveCount(0);

  await clip.record('inbox/mark-unread-from', async () => {
    await clip.caption(
      'You’ve read NW-118 in Inbox, but want to come back to part of it later.',
      { flash: inboxRow(page, 'NW-118') },
    );
    await clip.caption(
      'Open the issue’s Activity tab, which lists every change in order.',
      { flash: page.getByTestId('issue-tabs-activity') },
    );
    await clip.click(page.getByTestId('issue-tabs-activity'));
    // Priya's mention is NW-118's one change: drawn as a comment, since it
    // has words, so it's the Activity list's first row, whatever its kind.
    const change = page
      .getByRole('listbox', { name: 'Activity' })
      .getByRole('option')
      .first();
    await expect(change).toBeVisible();
    await clip.caption(
      'Right-click the change to return to, and choose Mark unread from here.',
      { flash: change },
    );
    await clip.click(change, { button: 'right' });
    await clip.click(row(page, 'Mark unread from here'));
    await expect(unread).toHaveCount(1);
    await clip.spotlight(inboxRow(page, 'NW-118'));
    await clip.caption(
      'NW-118 is unread again in Inbox, from that change onward.',
      { flash: unread },
    );
    await clip.spotlight(null);
    await clip.caption(
      'The item stays marked unread until you come back to it.',
    );
  });
});

test('what notifies, and the badge', async ({ page, clip }) => {
  await inboxCalm(page);
  await clip.record('inbox/notifications', async () => {
    await clip.caption(
      'Sam can’t miss a handover to test, so Sam chooses what should ping, and when.',
    );
    await clip.spotlight(inboxNav(page).getByTestId('sidebar-nav-badge'));
    await clip.caption(
      'The number beside Inbox in the sidebar counts the items you haven’t read yet.',
    );
    await clip.spotlight(null);
    await clip.caption('The rest lives in Settings. Press ⌘, to open them.');
    await clip.keys('Mod+,');
    await clip.caption('Pick Notifications from the list on the left.', {
      flash: section(page, 'notifications'),
    });
    await clip.click(section(page, 'notifications'));
    await clip.spotlight(settingRow(page, 'notifications.notifyFor'));
    await clip.caption(
      'Notify for decides which Inbox items send you a desktop notification, if any.',
    );
    await clip.spotlight(settingRow(page, 'notifications.quietHours'));
    await clip.caption(
      'Quiet hours hold notifications back, then send them as one summary.',
    );
    await clip.spotlight(settingRow(page, 'notifications.digest'));
    await clip.caption(
      'A morning digest sends one summary instead of pinging you overnight.',
    );
    await clip.spotlight(null);
    await clip.caption('One more setting lives under General.', {
      flash: section(page, 'general'),
    });
    await clip.click(section(page, 'general'));
    await clip.spotlight(settingRow(page, 'general.dockBadge'));
    await clip.caption(
      'Dock badge picks what the number on the app icon counts: unread, all of Inbox, or nothing.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Pinged for what matters, and left in peace when you’re off.',
    );
  });
});

test('notify me when…', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('rules/notify-me', async () => {
    await clip.caption(
      'NW-118 is waiting on design. You want to know the moment it moves on.',
      { flash: issueRow(page, 'NW-118') },
    );
    await clip.caption('Right-click the issue and choose Notify me when…');
    await clip.click(issueRow(page, 'NW-118'), { button: 'right' });
    await clip.flash(row(page, /Notify me when/));
    await clip.click(row(page, /Notify me when/));
    const dialog = page.getByTestId('rule-from-event');
    await expect(dialog).toBeVisible();
    const name = dialog.getByTestId('input-rule-name');
    await expect(name).toHaveValue('Notify me when NW-118 moves');
    await clip.spotlight(name);
    await clip.caption(
      'Relay drafts a rule for just this issue: a check run on each change from Jira.',
    );
    await clip.spotlight(null);
    const value = dialog
      .getByTestId('rule-condition-row-value')
      .filter({ hasText: /^Value$/ });
    await clip.caption('Only the status it should move to is left to pick.', {
      flash: value,
    });
    await clip.click(value);
    const inReview = page.getByTestId('picker-item-in-review');
    await clip.click(inReview);
    // A picker that stays open for more closes on Escape; the dialog stays.
    if (await inReview.isVisible()) await clip.keys('Escape');
    await expect(name).toHaveValue('Notify me when NW-118 moves to In Review');
    await clip.spotlight(name);
    await clip.caption('Pick In Review, and the rule’s name follows along.');
    await clip.spotlight(null);
    await clip.caption('Click Create rule to start watching.', {
      flash: dialog.getByTestId('rule-from-event-create'),
    });
    await clip.click(dialog.getByTestId('rule-from-event-create'));
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Notify me when NW-118 moves to In Review',
    );
    await clip.caption(
      'When NW-118 reaches In Review, it lands in your Inbox and you get a notification.',
    );
  });
});

test('re-check Inbox', async ({ page, clip }) => {
  await ready(page);
  // Mentioned me turned off earlier, without applying it to what's stored.
  await show(page, 'rules');
  await rule(page, 'Mentioned me').getByTestId('rule-row-enabled').click();
  await page.getByTestId('save-impact-dismiss').click();
  await show(page, 'inbox');
  await expect(inboxRow(page, 'NW-118')).toBeVisible();
  await clip.record('rules/recheck', async () => {
    await clip.caption(
      'Inbox holds the Jira changes your rules send there. Rules are checks you can switch off.',
    );
    await clip.spotlight(inboxRow(page, 'NW-118'));
    await clip.caption(
      'You switched off the Mentioned me rule, but this older mention stayed.',
    );
    await clip.caption(
      'Switching a rule off only affects new changes, unless you apply it to old ones.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'To tidy up, right-click Inbox in the sidebar and choose Re-check Inbox.',
      { flash: inboxNav(page) },
    );
    await clip.click(inboxNav(page), { button: 'right' });
    await clip.flash(row(page, 'Re-check Inbox'));
    await clip.click(row(page, 'Re-check Inbox'));
    await expect(page.getByTestId('confirm-detail')).toBeVisible();
    await clip.spotlight(page.getByTestId('confirm-detail'));
    await clip.caption(
      'Relay first says what would come in or leave, over the last 30 days.',
    );
    await clip.spotlight(null);
    await clip.caption('Click Apply to go ahead.', {
      flash: page.getByTestId('confirm-accept'),
    });
    await clip.click(page.getByTestId('confirm-accept'));
    await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
    await clip.caption('NW-118 has left, and Inbox matches your rules again.');
    await clip.caption(
      'Re-check whenever you like, and press ⌘Z if you change your mind.',
    );
  });
});

test('a rule’s heads-up', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'rules');
  await clip.record('rules/heads-up', async () => {
    await clip.caption(
      'Rules decide which Jira changes reach your Inbox. Mentioned me is one of them.',
      { flash: rule(page, 'Mentioned me') },
    );
    await clip.caption(
      'To make a variant of it, start from a copy instead of a blank rule.',
    );
    await clip.click(rule(page, 'Mentioned me'));
    await clip.caption('Press ⌘D to duplicate the rule you’ve selected.');
    await clip.keys('Mod+D');
    const headsUp = page.getByTestId('rule-heads-up').first();
    await expect(headsUp).toBeVisible();
    await clip.spotlight(headsUp);
    await clip.caption(
      'A heads-up note on the copy warns that another rule already does exactly this.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Change the copy until the warning goes, so no rule is wasted.',
    );
  });
});
