// Attachments in Jira: attached, removed, undone and redone, the thumbnail Jira
// makes, and a removal undone offline. Against the fake Jira (e2e/fake-jira/,
// docs/testing.md › End to end).

import type { Page } from '@playwright/test';
import {
  API,
  expect,
  goOffline,
  goOnline,
  test,
  refreshAfter,
  inJira,
  allSent,
} from '../fake-jira';
import {
  openIssue,
  pick,
  ready,
  redo,
  undo,
  waiting,
  issueMenu,
} from '../helpers';

/** A file tile under the description, by its name. */
const fileTile = (page: Page, name: string) =>
  page.getByTestId('issue-attachment').filter({ hasText: name });

/** Attaches a file (text unless said) from the issue page's header, as the picker gives it. */
async function attach(
  page: Page,
  name: string,
  content: Buffer,
  mimeType = 'text/plain',
) {
  const chooser = page.waitForEvent('filechooser');
  await issueMenu(page, 'attach-file');
  await (await chooser).setFiles({ name, mimeType, buffer: content });
}

/** A small PNG, drawn in the window. */
const drawnPng = async (page: Page) =>
  Buffer.from(
    await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(160, 100);
      const g = canvas.getContext('2d');
      if (!g) throw new Error('no 2d context');
      g.fillStyle = '#2f6fde';
      g.fillRect(0, 0, 160, 100);
      g.fillStyle = '#ffffff';
      g.fillRect(20, 20, 120, 60);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }),
    'base64',
  );

test('attach a file from the issue page, undo takes it off Jira, redo and remove', async ({
  page,
  jira,
}) => {
  const path = `${API}/issue/NW-118/attachments`;
  const notes = Buffer.from('Unknown-product copy, checked with design.\n');
  await ready(page);
  await openIssue(page, 'NW-118');

  await attach(page, 'copy-notes.txt', notes);
  await expect(fileTile(page, 'copy-notes.txt')).toBeVisible();
  // One multipart part, the file as chosen, with the header Jira's XSRF
  // check wants.
  const sent = await jira.request({ method: 'POST', path });
  expect(sent.status).toBe(200);
  expect(sent.headers['x-atlassian-token']).toBe('no-check');
  expect(sent.headers['content-type']).toMatch(/^multipart\/form-data;/);
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);
  const [file] = inJira(jira, 'NW-118').attachments;
  expect(file).toMatchObject({
    filename: 'copy-notes.txt',
    mimeType: 'text/plain',
    size: notes.length,
  });
  expect(file.content.equals(notes)).toBe(true);

  await undo(page, 'Attach copy-notes.txt to NW-118');
  const removed = await jira.request({
    method: 'DELETE',
    path: `${API}/attachment/${file.id}`,
  });
  await refreshAfter(jira, 'NW-118', removed);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toHaveCount(0);
  expect(inJira(jira, 'NW-118').attachments).toEqual([]);

  await redo(page, 'Attach copy-notes.txt to NW-118');
  const again = await jira.request({ method: 'POST', path }, 2);
  await refreshAfter(jira, 'NW-118', again);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toBeVisible();
  const [back] = inJira(jira, 'NW-118').attachments;
  expect(back.content.equals(notes)).toBe(true);

  // Removed from its menu: Jira deletes it.
  await fileTile(page, 'copy-notes.txt').click({ button: 'right' });
  await pick(page, 'issues-delete-attachment');
  const deleted = await jira.request({
    method: 'DELETE',
    path: `${API}/attachment/${back.id}`,
  });
  await refreshAfter(jira, 'NW-118', deleted);
  await allSent(page);
  await expect(fileTile(page, 'copy-notes.txt')).toHaveCount(0);
  expect(inJira(jira, 'NW-118').attachments).toEqual([]);
});

test('an image attached online shows the thumbnail Jira makes of it', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const png = await drawnPng(page);

  await attach(page, 'unknown-product.png', png, 'image/png');
  const sent = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/attachments`,
  });
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);
  const [file] = inJira(jira, 'NW-118').attachments;
  expect(file).toMatchObject({ mimeType: 'image/png', size: png.length });

  // Uploaded, the tile draws Jira's thumbnail of it, asked at the tile's size
  // and with no generic icon in its place.
  const thumbnail = await jira.request({
    method: 'GET',
    path: `${API}/attachment/thumbnail/${file.id}`,
  });
  expect(thumbnail.status).toBe(200);
  expect(thumbnail.query).toMatchObject({ fallbackToDefault: 'false' });
  const image = fileTile(page, 'unknown-product.png').locator('img');
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(160);
});

test('a file removed while offline and undone never leaves Jira', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await attach(page, 'checklist.txt', Buffer.from('Release checklist.\n'));
  const sent = await jira.request({
    method: 'POST',
    path: `${API}/issue/NW-118/attachments`,
  });
  await refreshAfter(jira, 'NW-118', sent);
  await allSent(page);

  await goOffline(app);
  await fileTile(page, 'checklist.txt').click({ button: 'right' });
  await pick(page, 'issues-delete-attachment');
  await expect(fileTile(page, 'checklist.txt')).toHaveCount(0);
  await expect(waiting(page)).toHaveText('1');

  await undo(page, 'Remove checklist.txt from NW-118');
  await expect(fileTile(page, 'checklist.txt')).toBeVisible();
  await allSent(page);
  await goOnline(app, page);
  expect(jira.received({ method: 'DELETE', path: /\/attachment\// })).toEqual(
    [],
  );
  expect(inJira(jira, 'NW-118').attachments).toHaveLength(1);
});
