// Sam on a train (docs/plans/docs-tutorials.md › Personas): the connection
// comes and goes, the work doesn't stop. Changes made offline, the list of
// what waits, a change Jira refuses, a new issue retried from Errors, Fetch
// everything before leaving, and a pause Jira asks for. The clips of
// website/guide/offline-tutorial.mdx. One test per clip, so one that breaks
// leaves the others made.

import type { ElectronApplication, Page } from '@playwright/test';
import { API, allSent, goOffline, goOnline } from '../fake-jira';
import {
  issueAssignee,
  issueHead,
  issuePriority,
  openIssue,
  ready,
  run,
  show,
  sidebarStatus,
  waiting,
} from '../helpers';
import { expect, test } from './clips';

const status = (page: Page) => sidebarStatus(page).getByTestId('sync-status');
const popover = (page: Page) =>
  sidebarStatus(page).getByTestId('outbox-popover');

/**
 * Holds main's reads of issue details until `releaseDetails`, so Fetch
 * everything stays in its Issues phase long enough to be seen; main's clock
 * runs two days ahead meanwhile, so nothing read at start-up is still fresh
 * (as offline-and-sync's working-offline.guide.ts does).
 */
const holdDetails = (app: ElectronApplication) =>
  app.evaluate(() => {
    const held = globalThis as unknown as {
      fetch: typeof fetch;
      releaseDetails?: () => void;
    };
    const now = Date.now;
    Date.now = () => now() + 2 * 24 * 60 * 60 * 1000;
    const gate = new Promise<void>((done) => {
      held.releaseDetails = () => {
        Date.now = now;
        done();
      };
    });
    const real = held.fetch;
    held.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : String(input);
      if (url.includes('/issue/bulkfetch')) await gate;
      return real(input, init);
    };
  });

const releaseDetails = (app: ElectronApplication) =>
  app.evaluate(() =>
    (
      globalThis as unknown as { releaseDetails?: () => void }
    ).releaseDetails?.(),
  );

// Sam, the team's tester, is on a train with no signal: NW-118 still needs its update.
test('offline: keep working, then the outbox', async ({ app, page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await goOffline(app);
  // Relay finds the connection gone the next time it reads from Jira: by
  // itself within the minute, here at once.
  await run(page, 'sync.refreshAll');
  await expect(status(page)).toContainText('Offline');

  await clip.record('offline/keep-working', async () => {
    await clip.caption(
      'Sam is on a train with no signal, and a Jira issue still needs an update.',
      { flash: issueHead(page), label: 'NW-118' },
    );
    await clip.spotlight(status(page));
    await clip.caption(
      'At the foot of the sidebar, the sync status says whether Relay can reach Jira.',
    );
    await clip.caption('Right now it says Offline: there’s no connection.');
    await clip.spotlight(null);
    await clip.caption(
      'Relay keeps issues on your computer, so Sam can keep working anyway.',
    );
    await clip.caption('First, Sam lowers the issue’s priority to Low.', {
      flash: issuePriority(page),
      label: 'Priority',
    });
    await clip.click(issuePriority(page));
    await clip.click(page.getByTestId('menu-item-low'));
    await expect(issuePriority(page)).toHaveText('Low');
    await clip.beat();
    await clip.caption('Then Sam writes a comment for the team.', {
      flash: page.getByTestId('editor-comment'),
    });
    await clip.click(page.getByTestId('editor-comment'));
    await clip.type('Checked the unknown-product copy with design.');
    await clip.click(page.getByTestId('issue-composer-comment'));
    const comment = page
      .getByTestId('comment')
      .filter({ hasText: 'Checked the unknown-product copy' });
    await expect(comment.getByTestId('sync-mark')).toBeVisible();
    await clip.spotlight(comment);
    await clip.caption(
      'The comment shows on the issue straight away, just as it would online.',
    );
    await clip.spotlight(comment.getByTestId('sync-mark'));
    await clip.caption('The small arrow on the comment is called a sync mark.');
    await clip.caption('A sync mark means Jira doesn’t have the comment yet.');
    await clip.spotlight(null);
    await expect(waiting(page)).toHaveText('2');
    await clip.spotlight(waiting(page));
    await clip.caption(
      'The sidebar counts two changes, the priority and the comment, waiting to reach Jira.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Sam keeps working, and Relay sends both to Jira once the signal is back.',
    );
  });

  // Still on NW-118, still offline, two changes waiting.
  await clip.record('offline/outbox', async () => {
    await clip.caption(
      'Sam is offline, and two changes to an issue are waiting to reach Jira.',
      { flash: waiting(page), label: 'Waiting' },
    );
    await clip.caption(
      'Before they go, Sam clicks the sync status in the sidebar to check them.',
      { flash: status(page) },
    );
    await clip.click(status(page));
    const changes = popover(page).getByTestId('outbox-change');
    await expect(changes).toHaveCount(2);
    await clip.spotlight(popover(page));
    await clip.caption(
      'The list that opens shows each change Relay will send, in the order they’ll go.',
    );
    const priority = changes.filter({ hasNotText: 'Comment' });
    const note = changes.filter({ hasText: 'Comment' });
    await clip.spotlight(priority);
    await clip.caption('First, the issue’s priority, lowered to Low.');
    await clip.spotlight(note);
    await clip.caption('Second, the comment Sam wrote for the team.');
    await clip.spotlight(null);
    await clip.caption(
      'Sam has second thoughts about the priority, so discards that change.',
      { flash: priority },
    );
    await clip.point(priority);
    await clip.click(priority.getByTestId('outbox-change-discard'));
    await expect(changes).toHaveCount(1);
    await expect(issuePriority(page)).not.toHaveText('Low');
    await clip.keys('Escape');
    await clip.spotlight(issuePriority(page));
    await clip.caption(
      'The issue’s priority goes back to what Jira has, as if never changed.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Later, the train comes out of the tunnel and the signal returns.',
    );
    await goOnline(app, page);
    await allSent(page);
    await expect(status(page)).toContainText('Synced');
    await clip.spotlight(status(page));
    await clip.caption(
      'Relay sends the comment by itself, and the sync status now says Synced.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Only the changes Sam meant to keep reach Jira, in the order they were made.',
    );
  });
});

// NW-118's priority, mid release freeze: Jira won't take it.
test('a change Jira refuses', async ({ page, jira, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  jira.failNext({ method: 'PUT', path: `${API}/issue/NW-118` }, 400, [], {
    priority: 'Priority is locked while the release is frozen.',
  });

  await clip.record('offline/refused', async () => {
    await clip.caption(
      'Sam decides a Jira issue can wait, and lowers its priority to Low.',
      { flash: issuePriority(page), label: 'Priority' },
    );
    await clip.click(issuePriority(page));
    await clip.click(page.getByTestId('menu-item-low'));
    const refused = page.getByTestId('notice-dialog');
    await expect(refused).toContainText('Jira refused a change on NW-118');
    await clip.spotlight(refused);
    await clip.caption(
      'Relay sends each change to Jira in the background. This time Jira refused it, and Relay says so straight away.',
    );
    await clip.spotlight(null);
    const show = page.getByTestId('notice-dialog-accept');
    await expect(show).toHaveText('Show changes');
    await clip.caption('Sam picks Show changes to find out why.', {
      flash: show,
    });
    await clip.click(show);
    await expect(popover(page).getByTestId('outbox-popover-title')).toHaveText(
      'Not saved',
    );
    const change = popover(page).getByTestId('outbox-change');
    await expect(change).toContainText(
      'Priority is locked while the release is frozen.',
    );
    await clip.spotlight(change);
    await clip.caption(
      'The list shows Jira’s own reason: priority is locked while the release is frozen.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Sam discards the refused change, so the issue matches Jira again.',
      { flash: change },
    );
    await clip.point(change);
    await clip.click(change.getByTestId('outbox-change-discard'));
    await expect(change).toHaveCount(0);
    await expect(issuePriority(page)).not.toHaveText('Low');
    await clip.spotlight(issuePriority(page));
    await clip.caption('The priority is back to what Jira has.');
    await clip.beat();
    await clip.spotlight(null);
    await clip.caption(
      'When Jira refuses a change, Relay always tells you, and shows you why.',
    );
  });
});

// A quick new issue from My work, that Jira turns away.
test('a refused new issue, retried from Errors', async ({
  page,
  jira,
  clip,
}) => {
  await ready(page);
  await show(page, 'myWork');
  const create = { method: 'POST', path: `${API}/issue` };
  jira.failNext(create, 400, [], {
    parent: 'Please select valid parent issue.',
  });

  await clip.record('offline/errors-retry', async () => {
    await clip.caption(
      'Sam needs a new Jira issue for the empty price list’s text.',
    );
    await clip.caption(
      'Sam creates one from My work, the list of Sam’s own issues.',
      {
        flash: page.getByTestId('issue-view-controls-new-issue'),
        label: 'New issue',
      },
    );
    await clip.click(page.getByTestId('issue-view-controls-new-issue'));
    await clip.click(page.getByTestId('new-issue-summary'));
    await clip.type('Empty price list copy');
    await clip.click(page.getByTestId('new-issue-create'));
    await jira.request(create);
    const refused = page.getByTestId('notice-dialog');
    await expect(refused).toContainText('Jira refused a change on');
    await clip.spotlight(refused);
    await clip.caption(
      'Jira turned the new issue away, and Relay says so straight away.',
    );
    await clip.spotlight(null);
    const dismiss = page.getByTestId('notice-dialog-cancel');
    const warning = sidebarStatus(page).getByTestId('errors-status');
    await expect(warning).toBeVisible();
    await clip.caption(
      'Sam dismisses the message. A warning stays in the sidebar for later.',
      { flash: dismiss },
    );
    await clip.click(dismiss);
    await expect(refused).toHaveCount(0);
    await clip.spotlight(warning);
    await clip.beat();
    await clip.spotlight(null);
    await clip.caption(
      'Clicking the warning opens Errors, the page listing everything that went wrong.',
      { flash: warning },
    );
    await clip.click(warning);
    await expect(page.getByTestId('list-page-header-heading')).toHaveText(
      'Errors',
    );
    const row = page
      .getByTestId('error-row')
      .filter({ hasText: 'Please select valid parent issue.' });
    await clip.caption(
      'Each row is one problem. Sam opens the one about the new issue.',
      {
        flash: row,
      },
    );
    await clip.click(row);
    await expect(page.getByTestId('error-detail')).toBeVisible();
    await clip.spotlight(page.getByTestId('error-detail-message'));
    await clip.caption(
      'Jira’s own message says the new issue needed a valid parent issue.',
    );
    await clip.spotlight(null);
    const retry = page.locator(
      '[data-testid="pane-header-tool"][data-tool="errors.retryChange"]',
    );
    await clip.caption('Nothing Sam wrote is lost: Relay kept the new issue.');
    await clip.caption(
      'The Retry change button sends the same issue to Jira once more.',
      { flash: retry, label: 'Retry change' },
    );
    await clip.click(retry);
    await jira.request({
      ...create,
      where: (request) => request.status !== 400,
    });
    await expect(row).toHaveAttribute('data-resolved', 'true');
    await clip.spotlight(row);
    await clip.caption(
      'This time Jira accepts it, and the error is marked resolved.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'When Jira says no, your work waits safely for a second try.',
    );
  });
});

// The evening before the trip: will every issue open on the train?
test('Fetch everything before leaving', async ({ app, page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await holdDetails(app);

  await clip.record('offline/fetch-everything', async () => {
    await clip.caption(
      'Sam has a train ride tomorrow, with little or no signal on the way.',
    );
    await clip.caption(
      'Relay keeps your lists offline, but not every issue’s full text is downloaded yet.',
    );
    await clip.caption(
      'Fetch everything for offline downloads it all now. It’s in the View menu, under Sync.',
      { flash: page.getByTestId('issue-view-controls-display'), label: 'View' },
    );
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.point(page.getByTestId('menu-item-sync'));
    await clip.click(page.getByTestId('menu-item-issues-fetch-everything'));
    await clip.caption(
      'The sync status, at the foot of the sidebar, shows how far the download has got.',
      { flash: status(page) },
    );
    await clip.click(status(page));
    await expect(popover(page).getByTestId('outbox-popover-title')).toHaveText(
      'Fetching everything',
    );
    const step = (label: string) =>
      popover(page)
        .getByTestId('outbox-step')
        .filter({
          has: page.getByTestId('outbox-step-label').getByText(label, {
            exact: true,
          }),
        });
    await expect(step('Issues')).toHaveAttribute('data-state', 'running');
    await clip.spotlight(step('Epics'));
    await clip.caption(
      'First come the epics and their issues. That step is done.',
    );
    await clip.spotlight(step('Issues'));
    await clip.caption(
      'Now it downloads each issue’s description and comments, a batch at a time.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'The remaining steps, such as links and images, follow on their own.',
    );
    await releaseDetails(app);
    await expect(status(page)).toContainText('Synced', { timeout: 30_000 });
    await clip.spotlight(status(page));
    await clip.caption(
      'The sync status says Synced: everything is now kept on this computer.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Tomorrow on the train, every issue opens, signal or not.',
    );
  });
});

// Taking over the release checklist, while Jira is busy.
test('a pause Jira asks for', async ({ page, jira, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-220');
  const assign = { method: 'PUT', path: `${API}/issue/NW-220/assignee` };
  jira.rateLimitNext(assign, 0);

  await clip.record('offline/rate-limit', async () => {
    await clip.caption(
      'You hand the release checklist for version 4.2 to a teammate, Sam Okafor.',
      { flash: issueAssignee(page), label: 'Assignee' },
    );
    await clip.click(issueAssignee(page));
    await clip.click(page.getByTestId('menu-item-sam-okafor'));
    await jira.request(assign);
    await expect(waiting(page)).toHaveText('1');
    await clip.spotlight(status(page));
    await clip.caption('Relay sends the change to Jira in the background.');
    await clip.caption(
      'But Jira is busy right now, and asks Relay to slow down.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Click the sync status in the sidebar to see what’s happening.',
    );
    await clip.click(status(page));
    await expect(popover(page).getByTestId('outbox-popover-title')).toHaveText(
      'Paused by Jira',
    );
    await clip.spotlight(popover(page).getByTestId('outbox-popover-sentence'));
    await clip.caption(
      'The list says Paused by Jira. Relay waits until the time Jira asked for.',
      { flash: popover(page).getByTestId('outbox-popover-title') },
    );
    await clip.spotlight(popover(page).getByTestId('outbox-change'));
    await clip.caption(
      'The new assignee waits in this list, kept safely, not lost.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'There’s nothing to do: once the pause is over, Relay sends the change by itself.',
    );
  });
});
