// Sam the tester's morning (docs/plans/docs-tutorials.md › Personas): Jira
// sends everything, Inbox holds only what one of Sam's rules sent there. Sam
// works through it, snoozes what can wait, and tunes the rules. The clips of
// website/guide/inbox-tutorial.mdx, each a small story that stands alone.
// One test per clip, so one that breaks leaves the others made. The demo
// (src/main/demo/seed.ts): six items, NW-118's a mention from Priya, NW-112's
// a comment by Priya (her priority bump reaches no rule, so it's hidden),
// NW-215 closed by Tom.

import type { Page } from '@playwright/test';
import { addRule, inboxRow, ready, ruleAsks, show } from '../helpers';
import { expect, test } from './clips';

const rule = (page: Page, name: string) =>
  page.locator(`[data-testid="rule-row"][data-rule-name="${name}"]`);

/** A row of the menu that's open, by its words. */
const row = (page: Page, words: string | RegExp) =>
  page
    .locator('[data-testid^="menu-item-"]')
    .filter({ hasText: words })
    .first();

const count = (page: Page) => page.getByTestId('list-page-header-count');

/** The sidebar's Inbox row. */
const inboxNav = (page: Page) =>
  page.locator('[data-testid="sidebar-nav"][data-nav-id="inbox"]');

test('read, done, undo', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('inbox/work-through', async () => {
    await clip.caption(
      'Jira tells you about almost every change. Which ones actually need you today?',
    );
    await clip.caption(
      'Relay’s Inbox answers that. Open it from the sidebar, or press G, then I, anywhere.',
      { flash: inboxNav(page) },
    );
    await clip.click(inboxNav(page));
    await expect(page.getByTestId('inbox-page')).toBeVisible();
    await expect(count(page)).toHaveText('6');
    await clip.spotlight(count(page));
    await clip.caption(
      'Inbox holds only the Jira changes your rules say matter to you.',
    );
    await clip.caption(
      'Rules are simple checks, like “someone mentioned me”. This morning, six items got through.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Start with NW-118, where Priya mentioned you in a comment.',
      {
        flash: inboxRow(page, 'NW-118'),
      },
    );
    await clip.click(inboxRow(page, 'NW-118'));
    await expect(page.getByTestId('issue-panel-header')).toBeVisible();
    await clip.caption(
      'The issue opens in a panel beside the list, so you never lose your place.',
      { flash: page.getByTestId('issue-panel-header') },
    );
    await clip.caption(
      'Once you’ve dealt with it, mark the item done. Press E, and it leaves Inbox.',
    );
    await clip.keys('E');
    await expect(inboxRow(page, 'NW-118')).toHaveCount(0);
    await expect(count(page)).toHaveText('5');
    await clip.spotlight(count(page));
    await clip.caption('The count drops to five: one less thing to look at.');
    await clip.spotlight(null);
    await clip.caption(
      'Marked it done too soon? Press ⌘Z to undo, and the item comes back.',
    );
    await clip.keys('Mod+Z');
    await expect(inboxRow(page, 'NW-118')).toBeVisible();
    await clip.caption('NW-118 is back in the list, just as it was.', {
      flash: inboxRow(page, 'NW-118'),
    });
    await clip.caption(
      'Inbox is a short list you can finish, not a flood of Jira emails.',
    );
  });
});

test('snooze, and bring it back early', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('inbox/snooze', async () => {
    await clip.caption(
      'Inbox lists the Jira changes your rules say need you. Some can wait a day.',
    );
    await clip.caption(
      'Priya commented on NW-112. It matters, just not this morning.',
      { flash: inboxRow(page, 'NW-112') },
    );
    await clip.click(inboxRow(page, 'NW-112'));
    await clip.caption(
      'Snoozing hides an item until a time you pick. Use the Snooze button, or press H.',
      { flash: page.getByTestId('inbox-detail-snooze') },
    );
    await clip.click(page.getByTestId('inbox-detail-snooze'));
    await clip.beat(600);
    const tomorrow = page
      .locator('[data-testid^="menu-item-tomorrow"]')
      .first();
    await clip.caption('Pick Tomorrow from the list of times.', {
      flash: tomorrow,
    });
    await clip.click(tomorrow);
    await expect(inboxRow(page, 'NW-112')).toHaveCount(0);
    await clip.caption(
      'NW-112 leaves Inbox now, and comes back by itself tomorrow.',
    );
    await clip.caption(
      'Need it sooner? The View menu at the top can list your snoozed items.',
      { flash: page.getByTestId('list-page-header-menu') },
    );
    await clip.click(page.getByTestId('list-page-header-menu'));
    await clip.caption('Choose Show snoozed.', {
      flash: page.getByTestId('menu-item-inbox-toggle-snoozed'),
    });
    await clip.click(page.getByTestId('menu-item-inbox-toggle-snoozed'));
    const snoozed = page.locator(
      '[data-testid="snoozed-item"][data-issue-key="NW-112"]',
    );
    await expect(snoozed).toBeVisible();
    await clip.spotlight(snoozed);
    await clip.caption(
      'There’s NW-112 among the snoozed items, waiting until tomorrow.',
    );
    await clip.spotlight(null);
    await clip.point(snoozed);
    await clip.caption('Bring back puts NW-112 into Inbox right away.', {
      flash: snoozed.getByTestId('snoozed-item-wake'),
    });
    await clip.click(snoozed.getByTestId('snoozed-item-wake'));
    await expect(inboxRow(page, 'NW-112')).toBeVisible();
    await clip.caption(
      'Snoozed items stay out of sight until they matter, but they’re never lost.',
      { flash: inboxRow(page, 'NW-112') },
    );
  });
});

test('several at once', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('inbox/bulk', async () => {
    await clip.caption(
      'Inbox lists the Jira changes your rules say need you. Some need no action at all.',
    );
    await clip.caption(
      'Tom closed NW-215, and you already know NW-209 is yours. Clear both together.',
      { flash: [inboxRow(page, 'NW-215'), inboxRow(page, 'NW-209')] },
    );
    // A row's box shows on hover until something is ticked.
    await clip.point(inboxRow(page, 'NW-215'));
    await clip.click(inboxRow(page, 'NW-215').getByTestId('inbox-item-check'));
    await clip.click(inboxRow(page, 'NW-209').getByTestId('inbox-item-check'));
    await expect(page.getByTestId('bulk-bar-count')).toHaveText('2 selected');
    await clip.spotlight(page.getByTestId('bulk-bar'));
    await clip.caption(
      'Tick the box on each row, and a bar appears that acts on all of them.',
    );
    await clip.caption('Done marks both items handled at once.', {
      flash: page.getByTestId('bulk-bar-done'),
    });
    await clip.spotlight(null);
    await clip.click(page.getByTestId('bulk-bar-done'));
    await expect(page.getByTestId('bulk-bar')).toHaveCount(0);
    await expect(count(page)).toHaveText('4');
    await clip.spotlight(count(page));
    await clip.caption('Both are gone in one click, and four items are left.');
    await clip.spotlight(null);
    await clip.caption('Changed your mind? Press ⌘Z once, and both come back.');
    await clip.keys('Mod+Z');
    await expect(inboxRow(page, 'NW-215')).toBeVisible();
    await expect(inboxRow(page, 'NW-209')).toBeVisible();
    await clip.caption(
      'Clear the obvious items fast, and keep your time for the rest.',
      { flash: [inboxRow(page, 'NW-215'), inboxRow(page, 'NW-209')] },
    );
  });
});

test('hide changes like this', async ({ page, clip }) => {
  await ready(page);
  // Sam's own rule, as a tester's Inbox would have it: every status move
  // someone else makes on Sam's issues. Applied, so Tom's move of NW-204
  // back to In Progress (hidden by the built-ins) heads its item.
  await addRule(
    page,
    {
      id: 'clip-status-moves',
      name: 'Status changed by someone else',
      enabled: true,
      when: { kind: 'change' },
      event: {
        match: 'all',
        conditions: [
          { field: 'change', op: 'is', value: ['status'] },
          // `ME` (src/shared/rules/model.ts): whoever uses Relay.
          { field: 'changedBy', op: 'isNot', value: [{ id: 'me' }] },
        ],
      },
      // The built-ins' MY_ISSUES: assigned, reported or worked on.
      if: {
        match: 'all',
        conditions: [
          {
            field: 'role',
            op: 'is',
            value: ['assignee', 'reporter', 'contributor'],
          },
        ],
      },
      // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
      then: [{ do: 'needs_me', reason: 'Moved' }],
      options: { stopOnMatch: false },
    },
    true,
  );
  const item = inboxRow(page, 'NW-204');
  await expect(item.getByTestId('inbox-item-summary')).toContainText(
    'In Progress',
  );
  await inboxRow(page, 'NW-118').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('inbox/hide-like-this', async () => {
    await clip.caption(
      'Sam tests the team’s work, so a rule sends every status move on it to Inbox.',
    );
    await clip.caption(
      'Tom moved NW-204 back to In Progress. There’s nothing to test until it’s ready again.',
      { flash: item.getByTestId('inbox-item-summary') },
    );
    await clip.click(item, { button: 'right' });
    await clip.caption(
      'Right-click the item and choose Hide changes like this.',
      { flash: row(page, /Hide changes like this/) },
    );
    await clip.click(row(page, /Hide changes like this/));
    const dialog = page.getByTestId('rule-from-event');
    await expect(dialog).toBeVisible();
    // A condition row by its field's label, as the editor draws it.
    const condition = (field: string) =>
      dialog.locator(
        `[data-testid="rule-condition-row"][data-field="${field}"]`,
      );
    await clip.caption(
      'A rule is a check Relay runs on each Jira change, to decide what reaches Inbox.',
    );
    await clip.spotlight(dialog);
    await clip.caption(
      'This one is filled in from that change: moved from In Review to In Progress, by Tom.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Remove the From and Changed by rows, so it hides every move to In Progress.',
      {
        flash: [condition('Status moved from'), condition('Changed by')],
      },
    );
    for (const field of ['Status moved from', 'Changed by']) {
      await clip.click(
        condition(field).getByTestId('rule-condition-row-remove'),
      );
      await expect(condition(field)).toHaveCount(0);
    }
    const name = dialog.getByTestId('input-rule-name');
    await clip.caption(
      'Name it Hide moves to In Progress, then click Create rule to keep it.',
      { flash: name },
    );
    await clip.click(name);
    await clip.keys('Mod+A');
    await clip.type('Hide moves to In Progress');
    await clip.click(dialog.getByTestId('rule-from-event-create'));
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Hide moves to In Progress',
    );
    await clip.caption(
      'From now on, work going into In Progress stays out of Sam’s Inbox. Moves toward testing still come in.',
    );
  });
});

test('a rule off, for good', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('rules/turn-off', async () => {
    await clip.caption(
      'Sam tests what the team builds. Chasing work that has stalled is someone else’s job.',
    );
    await clip.caption(
      'What reaches your Inbox is decided by rules. Open them with the Rules button.',
      { flash: page.getByTestId('list-page-header-rules') },
    );
    await clip.click(page.getByTestId('list-page-header-rules'));
    const stalled = rule(page, 'In progress, no update for 3 working days');
    const toggle = stalled.getByTestId('rule-row-enabled');
    await expect(stalled).toBeVisible();
    await clip.spotlight(stalled);
    await clip.caption(
      'Each rule is a simple check. This one flags your issues in progress that have gone quiet.',
    );
    await clip.caption(
      'Its switch turns the rule off, until you turn it on again. Press Space to do the same.',
      { flash: toggle },
    );
    await clip.spotlight(null);
    await clip.click(toggle);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await clip.caption(
      'Sam’s Inbox won’t flag quiet work any more. Nothing it held was deleted.',
    );
  });
});

test('a new rule', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('rules/new', async () => {
    await clip.caption(
      'You want every new comment on your issues to reach your Inbox.',
    );
    await clip.caption(
      'What reaches Inbox is decided by rules. Open them with the Rules button.',
      { flash: page.getByTestId('list-page-header-rules') },
    );
    await clip.click(page.getByTestId('list-page-header-rules'));
    await expect(rule(page, 'Mentioned me')).toBeVisible();
    await clip.caption(
      'New rule starts a blank one. Press ⌘N to do the same.',
      { flash: page.getByTestId('list-page-header-new') },
    );
    await clip.click(page.getByTestId('list-page-header-new'));
    const name = page.getByTestId('input-rule-name');
    await expect(name).toHaveValue('New rule');
    await clip.caption('Give it a name you’ll recognise later.', {
      flash: name,
    });
    await clip.click(name, { clickCount: 3 });
    await clip.type('Comments on my work');
    await clip.caption(
      'A rule reads like a sentence. It starts with what happened: pick Comment.',
      { flash: page.getByTestId('rule-condition-row-value').first() },
    );
    await clip.click(page.getByTestId('rule-condition-row-value').first());
    await clip.click(page.getByTestId('picker-item-comment'));
    await clip.keys('Escape');
    await clip.caption(
      'Its last part already sends each matching change to Inbox.',
      { flash: page.getByTestId('rule-action-row').first() },
    );
    await clip.caption(
      'Save it, or press ⌘S. It checks every change from now on.',
      {
        flash: page.getByTestId('editor-toolbar-save'),
      },
    );
    await clip.click(page.getByTestId('editor-toolbar-save'));
    const saved = rule(page, 'Comments on my work');
    await expect(saved).toBeVisible();
    await expect(page.getByTestId('list-page-header-count')).toHaveText('10');
    await clip.spotlight(saved);
    await clip.caption(
      'Your rule sits in the list beside the ones Relay comes with.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Rules run on your own computer, and decide the same way every time.',
    );
  });
});

test('a rule that asks before changing Jira', async ({ page, clip }) => {
  await ready(page);
  await inboxRow(page, 'NW-204').click();
  await expect(page.getByTestId('issue-panel-header')).toBeVisible();
  await clip.record('rules/ask', async () => {
    await clip.caption(
      'Rules are checks Relay runs on each Jira change. Some can change Jira for you.',
    );
    await clip.caption(
      'But a rule never changes Jira without asking you first.',
    );
    await ruleAsks(page, 'NW-220', {
      do: 'transition',
      to: { id: '10002', name: 'Done' },
    });
    await expect(page.getByTestId('rule-ask-dialog')).toBeVisible();
    await clip.spotlight(page.getByTestId('rule-ask-dialog-title'));
    await clip.caption(
      'A rule wants to move NW-220 to Done, so it asks you first.',
    );
    await clip.spotlight(page.getByTestId('rule-ask-note'));
    await clip.caption(
      'The note names the rule that asked, so you know where the request came from.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Approve lets the change through. Dismiss drops it, and nothing is written.',
      {
        flash: [
          page.getByTestId('rule-ask-approve'),
          page.getByTestId('rule-ask-dismiss'),
        ],
      },
    );
    await clip.click(page.getByTestId('rule-ask-approve'));
    await expect(page.getByTestId('toast-message').first()).toContainText(
      'Moved NW-220 to Done',
    );
    await clip.caption(
      'Approved: NW-220 moves to Done, and the change goes to Jira.',
      { flash: page.getByTestId('toast-message').first() },
    );
    await clip.caption(
      'Nothing changes behind your back, and ⌘Z undoes it if you need.',
    );
  });
});
