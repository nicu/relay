// Offline and sync (website/guide/offline-and-sync.mdx) and Working offline
// (website/guide/working-offline.mdx): changes made offline marked on what
// changed and listed in the title bar, files attached while offline, and
// Fetch Everything readying the issues for a trip.

import type { ElectronApplication, Page } from '@playwright/test';
import { goOffline } from '../fake-jira';
import {
  choose,
  issuePriority,
  openIssue,
  ready,
  show,
  sidebarStatus,
  waiting,
} from '../helpers';
import { expect, test } from './shots';

/** Toasts go by themselves; the shots are of what's under them. */
const toastsGone = (page: Page) =>
  expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

/** A small screenshot-like PNG, drawn in the window: a card form's error. */
const screenshotPng = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(640, 400);
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no 2d context');
      g.fillStyle = '#f4f5f7';
      g.fillRect(0, 0, 640, 400);
      g.fillStyle = '#ffffff';
      g.fillRect(120, 70, 400, 260);
      g.strokeStyle = '#d0d4da';
      g.strokeRect(120, 70, 400, 260);
      g.fillStyle = '#1f2328';
      g.font = 'bold 22px sans-serif';
      g.fillText('Price list', 150, 115);
      g.fillStyle = '#e9ebee';
      g.fillRect(150, 140, 340, 40);
      g.fillRect(150, 195, 160, 40);
      g.fillRect(330, 195, 160, 40);
      g.fillStyle = '#c62828';
      g.font = '16px sans-serif';
      g.fillText('Product code not found.', 150, 270);
      g.fillStyle = '#2f6fde';
      g.fillRect(150, 285, 340, 30);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }),
    'base64',
  );

test('changes made offline, marked until Jira has them', async ({
  app,
  page,
  shot,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await goOffline(app);

  // A priority, a comment and an hour logged, all while offline.
  await choose(page, issuePriority(page), 'low');
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('Checked the unknown-product copy with design.');
  await page.getByTestId('issue-composer-comment').click();
  const comment = page
    .getByTestId('comment')
    .filter({ hasText: 'Checked the unknown-product copy' });
  await expect(comment.getByTestId('sync-mark')).toBeVisible();
  await page.getByTestId('issue-header-log-time').click();
  await page.getByTestId('worklog-fields-duration').fill('1h 30m');
  await page.getByTestId('worklog-fields-comment').fill('Unknown-product copy');
  await page.getByTestId('log-time-submit').click();
  await expect(waiting(page)).toHaveText('3');
  await toastsGone(page);
  await page.mouse.move(0, 0);
  await shot('sync/pending');
  await shot('sync/pending-comment', comment);

  // The title bar's list: what waits, in order.
  await sidebarStatus(page).getByTestId('sync-status').click();
  const list = sidebarStatus(page).getByTestId('outbox-popover');
  await expect(list.getByTestId('outbox-change')).toHaveCount(3);
  await shot('sync/pending-list', list);
  await page.keyboard.press('Escape');

  // The hour on the Timesheet, marked the same way.
  await show(page, 'timesheet');
  const block = page.locator(
    '[data-testid="worklog-block"][data-issue-key="NW-118"]',
    { has: page.getByTestId('worklog-block-mark') },
  );
  await expect(block).toBeVisible();
  await shot('sync/pending-worklog', block);
});

test('files attached while offline', async ({ app, page, shot }) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await goOffline(app);
  const png = await screenshotPng(page);

  // Two files from the header's paperclip: a screenshot and some notes.
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('issue-header-attach').click();
  await (
    await chooser
  ).setFiles([
    { name: 'unknown-product.png', mimeType: 'image/png', buffer: png },
    {
      name: 'copy-notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Unknown-product copy, checked with design.\n'),
    },
  ]);
  const tiles = page.getByTestId('issue-attachment');
  await expect(tiles).toHaveCount(2);
  await expect(
    tiles.filter({ hasText: 'unknown-product.png' }).locator('img'),
  ).toBeVisible();
  await expect(waiting(page)).toHaveText('2');
  await toastsGone(page);
  await page.mouse.move(0, 0);
  await shot('offline/attachments');

  // An image in a comment, from the comment box's paperclip: shown inline.
  await page.getByTestId('editor-comment').click();
  await page.keyboard.type('The error as it shows now:');
  await page.keyboard.press('Enter');
  const inline = page.waitForEvent('filechooser');
  await page.getByTestId('issue-composer-attach').click();
  await (
    await inline
  ).setFiles({ name: 'card-error.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByTestId('editor-comment').locator('img')).toBeVisible();
  await page.getByTestId('issue-composer-comment').click();
  const comment = page
    .getByTestId('comment')
    .filter({ hasText: 'The error as it shows now' });
  await expect(comment.locator('img')).toBeVisible();
  await toastsGone(page);
  await page.mouse.move(0, 0);
  await shot('offline/comment-image', comment);
});

/**
 * Holds main's reads of issue details until `releaseDetails`, so Fetch
 * Everything stays in its Issues phase long enough to be seen. Main's clock
 * runs two days ahead meanwhile: details the start-up sync already read would
 * still be fresh, skipped without a read, and the run over at once.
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

test('Fetch Everything, under way', async ({ app, page, shot }) => {
  await ready(page);
  await show(page, 'myWork');
  await holdDetails(app);
  // My work's View menu › Sync › Fetch Everything.
  await page.getByTestId('issue-view-controls-display').click();
  await page.getByTestId('menu-item-sync').hover();
  await page.getByTestId('menu-item-issues-fetch-everything').click();
  await sidebarStatus(page).getByTestId('sync-status').click();
  const list = sidebarStatus(page).getByTestId('outbox-popover');
  await expect(list.getByTestId('outbox-popover-title')).toHaveText(
    'Fetching everything',
  );
  await expect(list.getByText('0 of 17')).toBeVisible();
  await page.mouse.move(0, 0);
  await shot('offline/fetch-everything', list);
  await releaseDetails(app);
  await expect(sidebarStatus(page).getByTestId('sync-status')).toContainText(
    'Synced',
    {
      timeout: 30_000,
    },
  );
});
