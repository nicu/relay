// Theo's playbooks (docs/plans/docs-tutorials.md › Personas): the same few
// changes every time he picks an issue up, done in one go. Start work on
// NW-121 from My work, a comment step added to it, a new branch that offers
// it, and a rule that runs it, asking first. The demo's NW-121 is Theo's,
// To Do, so Start work moves it and starts its timer (it's already his).
// The clips of website/guide/automation-tutorial.mdx; one test per clip.

import type { Page } from '@playwright/test';
import { cutBranch, inFront, issueRow, ready, seed, show } from '../helpers';
import { expect, test } from './clips';

const playbook = (page: Page, name: string) =>
  page.locator(`[data-testid="playbook-row"][data-playbook-name="${name}"]`);
/** NW-121's timer in the sidebar, running. */
const running = (page: Page) =>
  page.locator(
    '[data-testid="sidebar-timer"][data-issue-key="NW-121"][data-running="true"]',
  );
const nw121Status = (page: Page) =>
  issueRow(page, 'NW-121').getByTestId('issue-row-status');

// Picking up NW-121 from My work: move it and time it, in one go.
test('run Start work on an issue', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('playbooks/run', async () => {
    await clip.caption(
      'You’re picking up issue NW-121, so it should go to In Progress, with a timer running.',
      { flash: issueRow(page, 'NW-121') },
    );
    await clip.click(issueRow(page, 'NW-121'), { button: 'right' });
    await clip.point(page.getByTestId('menu-item-playbooks-pick'));
    await clip.caption(
      'A playbook is a few routine steps Relay does on an issue, all in one go.',
    );
    await clip.caption(
      'Right-click the issue, choose Run a playbook, then the Start work playbook.',
      { flash: page.getByTestId('menu-item-playbooks-pick') },
    );
    await clip.click(page.getByTestId('menu-item-start-work'));
    await expect(page.getByTestId('playbook-run')).toBeVisible();
    await clip.spotlight(page.getByTestId('playbook-run-steps'));
    await clip.caption(
      'Start work lists its steps, each one ticked. Untick a step to skip it just this once.',
    );
    await clip.spotlight(null);
    await clip.caption('Press Run to do every ticked step.', {
      flash: page.getByTestId('playbook-run-run'),
    });
    await clip.click(page.getByTestId('playbook-run-run'));
    await expect(running(page)).toHaveCount(1);
    await clip.spotlight(nw121Status(page));
    await clip.caption('NW-121’s status is now In Progress.');
    await clip.spotlight(running(page));
    await clip.caption(
      'And NW-121’s timer is running in the sidebar, counting the time you spend on it.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Changed your mind? Undo the whole run at once. Press ⌘Z to undo.',
    );
    await clip.keys('Mod+Z');
    await expect(running(page)).toHaveCount(0);
    await clip.beat();
    await clip.caption('Every issue started the same way, in one click.');
  });
});

// Theo always says "on it" when he picks something up: Start work can too.
test('edit a playbook', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('playbooks/edit', async () => {
    await clip.caption(
      'You always post an “on it” comment when you pick up an issue. Can Relay do that?',
    );
    await clip.keys('Mod+K');
    await clip.type('Playbooks');
    // ↵ runs the first row: the page, not Turn off Playbooks.
    await expect(page.getByTestId('palette-item').first()).toHaveAttribute(
      'data-item-id',
      'palette:nav.playbooks',
    );
    await clip.keys('Enter');
    await expect(page.getByTestId('playbooks-page')).toBeVisible();
    await clip.caption(
      'The Playbooks page lists your playbooks, routine steps Relay runs on an issue in one go.',
    );
    await clip.caption(
      'To open the Playbooks page from anywhere, press ⌘K and type Playbooks.',
    );
    await clip.click(playbook(page, 'Start work'));
    await expect(page.getByTestId('playbook-form-name')).toHaveValue(
      'Start work',
    );
    await clip.caption(
      'Start work is the playbook for picking up an issue. Add a step to the playbook.',
      { flash: page.getByTestId('rule-editor-section-add') },
    );
    await clip.click(page.getByTestId('rule-editor-section-add'));
    await clip.click(page.getByTestId('menu-item-comment'));
    const comment = page.getByTestId('playbook-form-comment').last();
    await expect(comment).toBeVisible();
    await clip.click(comment);
    await clip.type('Picked up {key}: on it.');
    await clip.spotlight(comment);
    await clip.caption(
      'The new step posts a comment, with {key} replaced by the issue’s key each time.',
    );
    await clip.spotlight(null);
    await clip.caption('Save the playbook to keep the new step.', {
      flash: page.getByTestId('editor-toolbar-save'),
    });
    await clip.click(page.getByTestId('editor-toolbar-save'));
    const steps = playbook(page, 'Start work').getByTestId(
      'playbook-row-steps',
    );
    await expect(steps).toHaveText('4 steps');
    await clip.spotlight(steps);
    await clip.caption(
      'Saved. The Start work playbook now has four steps instead of three.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Next time you start work on an issue, the comment is posted along with the rest.',
    );
  });
});

// Theo cuts branches in the terminal; Relay notices and offers Start work.
test('a new branch offers Start work', async ({ page, app, folder, clip }) => {
  await ready(page);
  await inFront(app, true);
  await show(page, 'myWork');
  await clip.record('playbooks/branch', async () => {
    await clip.caption(
      'You start work in git, by making a branch. Does Jira have to wait for you?',
    );
    // A branch named for NW-121 in the linked repository, as `git
    // checkout -b` would make it.
    await cutBranch(page, folder, 'nw-121-checkout');
    const offer = page.getByTestId('notice-dialog');
    await expect(page.getByTestId('notice-dialog-detail')).toHaveText(
      'NW-121 has a new branch, nw-121-checkout.',
    );
    await clip.spotlight(offer);
    await clip.caption(
      'Relay noticed a new branch named for issue NW-121 in your linked code folder.',
    );
    await clip.caption(
      'Relay offers to run Start work, a playbook that moves the issue and starts its timer.',
    );
    await clip.spotlight(null);
    await clip.caption('One click on the dialog’s button runs Start work.', {
      flash: page.getByTestId('notice-dialog-accept'),
    });
    await clip.click(page.getByTestId('notice-dialog-accept'));
    await expect(page.getByTestId('toast-message')).toHaveText(
      'Start work on NW-121: 2 done',
    );
    await expect(running(page)).toHaveCount(1);
    await clip.spotlight(nw121Status(page));
    await clip.caption('NW-121’s status is now In Progress.');
    await clip.spotlight(running(page));
    await clip.caption('And NW-121’s timer is running in the sidebar.');
    await clip.spotlight(null);
    await clip.caption('Make the branch, and Jira catches up in one click.');
  });
});

// A rule starts what Theo is given, but only once he says yes.
test('a rule runs a playbook, asking first', async ({ page, clip }) => {
  await ready(page);
  // A rule whose Then is Run playbook; its ask is seeded in the clip: rules
  // only ask on a sync, which the demo never has (helpers' ruleAsks).
  await page.evaluate(() =>
    (
      window as unknown as {
        relay: {
          data: {
            mutate(n: string, p: unknown, o: unknown): Promise<unknown>;
          };
        };
      }
    ).relay.data.mutate(
      'ruleCreate',
      {
        rule: {
          id: 'guide-start-work',
          name: 'Start what I’m given',
          enabled: true,
          when: { kind: 'state' },
          event: { match: 'all', conditions: [] },
          if: { match: 'all', conditions: [] },
          // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
          then: [
            {
              do: 'playbook',
              playbookId: 'start-work',
              playbookName: 'Start work',
            },
          ],
          options: { stopOnMatch: false },
        },
      },
      { undoable: false },
    ),
  );
  await show(page, 'myWork');
  await clip.record('playbooks/rule', async () => {
    await clip.caption(
      'A rule is an automation you set up in Relay: when something happens, it acts.',
    );
    await clip.caption(
      'Say you have a rule that starts each issue you’re given, but asks you first.',
    );
    await seed(page, {
      ruleAsks: [
        {
          id: 'ask:guide-start-work',
          ruleId: 'guide-start-work',
          issueKey: 'NW-121',
          action: {
            do: 'playbook',
            playbookId: 'start-work',
            playbookName: 'Start work',
          },
        },
      ],
    });
    const dialog = page.getByTestId('rule-ask-dialog');
    await expect(dialog).toBeVisible();
    await clip.spotlight(dialog);
    await clip.caption(
      'The rule asks before it runs Start work on issue NW-121.',
    );
    await clip.caption(
      'Start work is a playbook, a few steps that move the issue and start its timer.',
    );
    await clip.spotlight(null);
    await clip.caption('Click Approve to let the playbook run.', {
      flash: page.getByTestId('rule-ask-approve'),
    });
    await clip.click(page.getByTestId('rule-ask-approve'));
    await expect(dialog).toHaveCount(0);
    await expect(running(page)).toHaveCount(1);
    await clip.spotlight(running(page));
    await clip.caption(
      'Start work ran, so NW-121’s timer is now running in the sidebar.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'The rule handles the routine, and nothing runs without your OK.',
    );
  });
});
