// Sam the tester's handovers (docs/plans/docs-tutorials.md › Personas): what
// in 4.2 is ready to test, an issue that passes, one that fails and goes
// back, the bug found on the way, and the browser recording that shows it.
// The clips of website/guide/testing-tutorial.mdx, each a small story that
// stands alone. One test per clip, so one that breaks leaves the others made.
// The demo (src/main/demo/seed.ts): NW-112, the supplier price list import,
// and Tom's NW-212, the warehouse status in the order header, both In
// Review; NW-212 in the Order tracking epic (NW-200); the tester's recording
// of order 1042 (src/main/demo/captures.ts).

import type { Page } from '@playwright/test';
import {
  group,
  issueRow,
  issueStatus,
  openIssue,
  ready,
  run,
  show,
} from '../helpers';
import { expect, test, type Clip } from './clips';

/** A row of the menu that's open, by its id's words (`in-progress`). */
const item = (page: Page, id: string) => page.getByTestId(`menu-item-${id}`);

/** An issue row in an issue menu (a picker of issues), by its key. */
const issueItem = (page: Page, key: string) =>
  page.locator(`[data-testid="menu-item-issue"][data-issue-key="${key}"]`);

/** A comment on the issue shown, by its words. */
const comment = (page: Page, text: string) =>
  page.getByTestId('comment').filter({ hasText: text }).last();

/** An attachment of the issue shown, by its file's name. */
const tile = (page: Page, name: string) =>
  page.getByTestId('issue-attachment').filter({ hasText: name });

/** A screenshot of the order header with no warehouse status, as a PNG. */
const headerPng = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(640, 400);
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no 2d context');
      g.fillStyle = '#f4f5f7';
      g.fillRect(0, 0, 640, 400);
      g.fillStyle = '#ffffff';
      g.fillRect(60, 60, 520, 120);
      g.fillStyle = '#1f2328';
      g.font = 'bold 22px sans-serif';
      g.fillText('Order 1042', 90, 105);
      g.font = '16px sans-serif';
      g.fillText('2 shipments', 90, 145);
      g.fillStyle = '#c62828';
      g.fillText('Warehouse: —', 330, 145);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }),
    'base64',
  );

/** Opens an issue that isn't in My work (Tom's NW-212), before a clip. */
async function showIssue(page: Page, key: string) {
  await run(page, 'issues.open', { key });
  await expect(page.getByTestId('issue-header-key')).toHaveText(key);
}

/** Writes a comment on the issue shown, at a person's pace. */
async function writeComment(page: Page, clip: Clip, text: string) {
  await clip.click(page.getByTestId('editor-comment'));
  await clip.type(text);
  await clip.click(page.getByTestId('issue-composer-comment'));
  await expect(comment(page, text)).toBeVisible();
}

test('what in 4.2 is ready to test', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  await clip.record('testing/ready', async () => {
    await clip.caption('What in release 4.2 is ready for Sam to test?');
    await clip.caption(
      'Press G, then R, for Releases, and open the 4.2 group’s page.',
    );
    await clip.keys('g');
    await clip.keys('r');
    await expect(page.getByTestId('issues-view-title')).toHaveText('Releases');
    const open = group(page, '4.2').getByTestId('group-header-open');
    await clip.click(open);
    await expect(page.getByTestId('epic-title')).toHaveText('4.2');
    await clip.caption(
      'Group it by Readiness, so issues are grouped by how close they are to done.',
      { flash: page.getByTestId('issue-view-controls-display') },
    );
    await clip.click(page.getByTestId('issue-view-controls-display'));
    await clip.point(item(page, 'grouping'));
    await expect(item(page, 'readiness')).toBeVisible();
    await clip.click(item(page, 'readiness'));
    await clip.keys('Escape');
    const review = group(page, 'In review or QA');
    await expect(review).toBeVisible();
    await clip.spotlight(review);
    await clip.caption(
      'In review or QA lists what’s built and waiting for a tester, like NW-112.',
      { flash: issueRow(page, 'NW-112') },
    );
    await clip.spotlight(null);
    await clip.caption(
      'Sam’s test list for the release, kept up to date by the team’s own moves.',
    );
  });
});

test('it passes', async ({ page, clip }) => {
  await ready(page);
  await openIssue(page, 'NW-112');
  const note =
    'Imported three suppliers’ price lists, including one with 2,000 rows.';
  await clip.record('testing/pass', async () => {
    await clip.caption(
      'Sam tested NW-112, the supplier price list import. It works.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'Write what was checked in a comment, so the team knows what was covered.',
      { flash: page.getByTestId('editor-comment') },
    );
    await writeComment(page, clip, note);
    await clip.caption(
      'Click the status chip under the title and choose Done.',
      { flash: issueStatus(page) },
    );
    await clip.click(issueStatus(page));
    await clip.click(item(page, 'done'));
    await expect(issueStatus(page)).toHaveText('Done');
    await clip.spotlight(issueStatus(page));
    await clip.caption(
      'NW-112 is Done, with Sam’s notes on it for anyone who looks later.',
      { flash: comment(page, note) },
    );
    await clip.spotlight(null);
  });
});

test('it fails, so send it back', async ({ page, clip }) => {
  await ready(page);
  await showIssue(page, 'NW-212');
  const png = await headerPng(page);
  const steps =
    'Open order 1042, shipped in two parts: the header shows no warehouse status.';
  await clip.record('testing/send-back', async () => {
    await clip.caption(
      'Tom moved NW-212, the warehouse status in the order header, to In Review.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption(
      'Sam tests it, and the status is missing on orders shipped in two parts.',
    );
    await clip.caption(
      'Write what broke in a comment, step by step, so Tom can see it too.',
      { flash: page.getByTestId('editor-comment') },
    );
    await writeComment(page, clip, steps);
    await clip.caption(
      'Press ⇧⌘U to attach the screenshot of the broken header.',
    );
    const chooser = page.waitForEvent('filechooser');
    await clip.keys('Mod+Shift+U');
    await (
      await chooser
    ).setFiles([
      { name: 'order-1042-header.png', mimeType: 'image/png', buffer: png },
    ]);
    await expect(tile(page, 'order-1042-header.png')).toBeVisible();
    await clip.caption(
      'Then click the status chip and choose In Progress, to send it back to Tom.',
      { flash: issueStatus(page) },
    );
    await clip.click(issueStatus(page));
    await clip.click(item(page, 'in-progress'));
    await expect(issueStatus(page)).toHaveText('In Progress');
    await clip.spotlight(issueStatus(page));
    await clip.caption(
      'Tom gets it back with what broke, and can fix it without asking.',
      {
        flash: [comment(page, steps), tile(page, 'order-1042-header.png')],
      },
    );
    await clip.spotlight(null);
  });
});

test('file the bug you found', async ({ page, clip, jira }) => {
  await ready(page);
  // Jira keys it after the project's last issue.
  const made = jira.nextKey('NW');
  await showIssue(page, 'NW-212');
  await clip.record('testing/new-bug', async () => {
    await clip.caption(
      'While testing NW-212, Sam finds a second bug, outside what Tom changed.',
      { flash: page.getByTestId('issue-header-key') },
    );
    await clip.caption('Press ⌘N to start a new Jira issue.');
    await clip.keys('Mod+N');
    await expect(page.getByTestId('new-issue-summary')).toBeFocused();
    await clip.caption('Its title says what goes wrong.', {
      flash: page.getByTestId('new-issue-summary'),
    });
    await clip.type('Order list sorts split orders by the wrong date');
    await clip.caption(
      'Make it a Bug, in the Order tracking epic, like NW-212.',
      {
        flash: [
          page.getByTestId('new-issue-type'),
          page.getByTestId('new-issue-epic'),
        ],
      },
    );
    await clip.click(page.getByTestId('new-issue-type'));
    await clip.click(item(page, 'bug'));
    await expect(page.getByTestId('new-issue-type')).toContainText('Bug');
    await clip.click(page.getByTestId('new-issue-epic'));
    await clip.click(issueItem(page, 'NW-200'));
    await expect(page.getByTestId('new-issue-epic')).toContainText(
      'Order tracking',
    );
    await clip.caption('Click Create to send it to Jira.', {
      flash: page.getByTestId('new-issue-create'),
    });
    await clip.click(page.getByTestId('new-issue-create'));
    await expect(page.getByTestId('issue-header-key')).toHaveText(made, {
      timeout: 20_000,
    });
    await clip.caption(
      'Press ⌘L and link it to NW-212, the story it was found in.',
    );
    await clip.keys('Mod+L');
    await clip.click(item(page, 'relates-to'));
    await clip.click(issueItem(page, 'NW-212'));
    const linked = page
      .getByTestId('issue-related')
      .locator('[data-testid="related-row"][data-issue-key="NW-212"]')
      .first();
    await expect(linked).toBeVisible();
    await clip.spotlight(linked);
    await clip.caption(
      'The bug and the story point at each other, here and in Jira.',
    );
    await clip.spotlight(null);
  });
});

test('evidence from the browser', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  const recording = page
    .locator('[data-testid="capture-row"][data-kind="recording"]')
    .filter({ hasText: 'Northwind order 1042' });
  const failed =
    'GET http://localhost:3000/api/orders/1042/warehouse-status → 500';
  const error = 'TypeError: shipments[1].warehouse is undefined';
  await clip.record('testing/capture', async () => {
    await clip.caption(
      'Sam recorded the broken order page with Relay’s Chrome extension, from its menu.',
    );
    await clip.caption(
      'Recordings wait on the Captures page. Press ⌘K and type Captures to open it.',
    );
    await clip.keys('Mod+K');
    await clip.type('Captures');
    await clip.keys('Enter');
    await expect(page.getByTestId('list-page-header-heading')).toHaveText(
      'Captures',
    );
    await clip.caption('Open the recording of order 1042.', {
      flash: recording,
    });
    await clip.click(recording);
    const detail = page.getByTestId('capture-detail');
    await expect(detail).toContainText(failed);
    await clip.spotlight(detail.getByText(failed).first());
    await clip.caption(
      'It caught the request that failed: the warehouse status, with a server error.',
    );
    await clip.spotlight(detail.getByText(error).first());
    await clip.caption(
      'And the error behind it, from the page’s console, the browser’s own log.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Right-click the recording, choose Attach to issue, and pick NW-212.',
    );
    await clip.click(recording, { button: 'right' });
    await clip.click(page.getByTestId('menu-item-captures-attach-selected'));
    await clip.type('NW-212');
    await clip.click(issueItem(page, 'NW-212'));
    await clip.caption('Press ⌘P and type 212 to open NW-212.');
    await clip.keys('Mod+P');
    await expect(page.getByTestId('quick-open')).toBeVisible();
    await clip.type('212');
    await clip.keys('Enter');
    await expect(page.getByTestId('issue-header-key')).toHaveText('NW-212');
    const attached = page.getByTestId('issue-attachment').first();
    await expect(attached).toBeVisible();
    await clip.spotlight(attached);
    await clip.caption(
      'Now NW-212 carries the evidence, so whoever fixes it sees what Sam saw.',
    );
    await clip.spotlight(null);
  });
});
