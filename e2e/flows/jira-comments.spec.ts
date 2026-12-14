// Comments in Jira: written, edited and deleted, each undone, and a comment
// whose answer was lost sent once. Against the fake Jira (e2e/fake-jira/,
// docs/testing.md › End to end).

import type { Page } from '@playwright/test';
import {
  API,
  expect,
  test,
  refreshAfter,
  inJira,
  goOffline,
  goOnline,
  allSent,
  paragraph,
  thread,
} from '../fake-jira';
import {
  comment,
  writeComment,
  openIssue,
  ready,
  sidebarStatus,
  undo,
  waiting,
} from '../helpers';

async function commentMenu(page: Page, text: string, item: string) {
  const mine = comment(page, text);
  await mine.hover();
  await mine.getByTestId('comment-menu').click();
  await page.getByTestId(`menu-item-${item}`).click();
}

test('comment, edit and delete, each undone, as Jira has them after each refresh', async ({
  page,
  jira,
}) => {
  const SEEDED = [
    'Unknown product codes and bad currencies now show inline.',
    '@Alex Morgan can you check the unknown-product copy with design before Friday?',
  ];
  const path = `${API}/issue/NW-118/comment`;
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('comment')).toHaveCount(2);

  // Written, then undone: Jira deletes it.
  await writeComment(page, 'Checked the copy with design');
  const first = await jira.request({ method: 'POST', path });
  expect(first.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', first);
  await allSent(page);
  const firstId = inJira(jira, 'NW-118').comments.at(-1)?.id;
  await expect(
    comment(page, 'Checked the copy with design').getByTestId('sync-mark'),
  ).toHaveCount(0);

  await undo(page, 'Comment on NW-118');
  const unwritten = await jira.request({
    method: 'DELETE',
    path: `${path}/${firstId}`,
  });
  await refreshAfter(jira, 'NW-118', unwritten);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toHaveCount(0);
  expect(thread(jira, 'NW-118')).toEqual(SEEDED);

  // Written again, and edited: Jira's copy changes in place.
  await writeComment(page, 'Checked the copy with design');
  const second = await jira.request({ method: 'POST', path }, 2);
  await refreshAfter(jira, 'NW-118', second);
  await allSent(page);
  const id = inJira(jira, 'NW-118').comments.at(-1)?.id;
  // Jira's copy, under Jira's id, before Edit: an editor opened on the local
  // one closes when the copy replaces it.
  await expect(
    comment(page, 'Checked the copy with design').getByTestId('sync-mark'),
  ).toHaveCount(0);

  await commentMenu(page, 'Checked the copy with design', 'comments-edit');
  const editor = comment(page, 'Checked the copy with design').getByTestId(
    'editor-comment',
  );
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Design signed off the copy');
  await page.getByTestId('text-edit-save').click();

  const edited = await jira.request({ method: 'PUT', path: `${path}/${id}` });
  expect(edited.body).toEqual({
    body: paragraph('Design signed off the copy'),
  });
  await refreshAfter(jira, 'NW-118', edited);
  await allSent(page);
  await expect(comment(page, 'Design signed off the copy')).toBeVisible();
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Design signed off the copy',
  ]);

  await undo(page, 'Edit comment on NW-118');
  const unedited = await jira.request(
    { method: 'PUT', path: `${path}/${id}` },
    2,
  );
  expect(unedited.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', unedited);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toBeVisible();
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Checked the copy with design',
  ]);

  // Deleted, then undone: Jira gets it back as a new comment. Delete is
  // its menu's last row, set apart.
  const mine = comment(page, 'Checked the copy with design');
  await mine.hover();
  await mine.getByTestId('comment-menu').click();
  await expect(
    page.locator(
      '[role="separator"] + [data-testid="menu-item-comments-delete"]',
    ),
  ).toHaveCount(1);
  await page.getByTestId('menu-item-comments-delete').click();
  const confirm = page.getByTestId('confirm-accept');
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  const deleted = await jira.request({
    method: 'DELETE',
    path: `${path}/${id}`,
  });
  await refreshAfter(jira, 'NW-118', deleted);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toHaveCount(0);
  expect(thread(jira, 'NW-118')).toEqual(SEEDED);

  await undo(page, 'Delete comment on NW-118');
  const restored = await jira.request({ method: 'POST', path }, 3);
  expect(restored.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await refreshAfter(jira, 'NW-118', restored);
  await allSent(page);
  await expect(comment(page, 'Checked the copy with design')).toBeVisible();
  await expect(page.getByTestId('comment')).toHaveCount(3);
  expect(thread(jira, 'NW-118')).toEqual([
    ...SEEDED,
    'Checked the copy with design',
  ]);
});

test('a comment whose answer was lost, then edited, is one comment in Jira', async ({
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const path = `${API}/issue/NW-118/comment`;
  jira.dropNext({ method: 'POST', path });
  await writeComment(page, 'Checked the copy with design');
  // Jira has it; the app never heard.
  await jira.request({ method: 'POST', path });
  expect(thread(jira, 'NW-118')).toHaveLength(3);
  await expect(waiting(page)).toHaveText('1');

  await commentMenu(page, 'Checked the copy with design', 'comments-edit');
  await comment(page, 'Checked the copy with design')
    .getByTestId('editor-comment')
    .click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Design signed off the copy');
  await page.getByTestId('text-edit-save').click();
  await expect(comment(page, 'Design signed off the copy')).toBeVisible();

  await sidebarStatus(page).getByTestId('sync-status').click();
  await sidebarStatus(page).getByTestId('outbox-popover-try-now').click();
  // It looks before sending again, and finds the one Jira took.
  await jira.request({
    method: 'GET',
    path,
    where: (read) => read.query.orderBy === '-created',
  });
  const id = inJira(jira, 'NW-118').comments.at(-1)?.id;
  const edited = await jira.request({ method: 'PUT', path: `${path}/${id}` });
  expect(edited.body).toEqual({
    body: paragraph('Design signed off the copy'),
  });
  await refreshAfter(jira, 'NW-118', edited);
  await allSent(page);
  expect(jira.received({ method: 'POST', path })).toHaveLength(1);
  expect(thread(jira, 'NW-118').slice(2)).toEqual([
    'Design signed off the copy',
  ]);
  await expect(comment(page, 'Design signed off the copy')).toHaveCount(1);
  await expect(page.getByTestId('comment')).toHaveCount(3);
});

test('a comment edited while it waits to be sent keeps its editor as Jira’s copy comes', async ({
  app,
  page,
  jira,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  const path = `${API}/issue/NW-118/comment`;
  await goOffline(app);
  await writeComment(page, 'Checked the copy with design');

  await commentMenu(page, 'Checked the copy with design', 'comments-edit');
  const editor = page.getByTestId('comment').getByTestId('editor-comment');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Design signed off');

  // Sent while the editor is open: Jira's copy replaces the local one.
  await goOnline(app, page);
  const written = await jira.request({ method: 'POST', path });
  expect(written.body).toEqual({
    body: paragraph('Checked the copy with design'),
  });
  await allSent(page);
  await expect(
    page.getByTestId('comment').getByTestId('sync-mark'),
  ).toHaveCount(0);
  await expect(editor).toContainText('Design signed off');

  // Back in it at the end, as a person would: the swap to Jira's copy may
  // have moved focus for a moment.
  await editor.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' the copy');
  await page.getByTestId('text-edit-save').click();
  const id = inJira(jira, 'NW-118').comments.at(-1)?.id;
  const edited = await jira.request({ method: 'PUT', path: `${path}/${id}` });
  expect(edited.body).toEqual({
    body: paragraph('Design signed off the copy'),
  });
  await allSent(page);
  expect(thread(jira, 'NW-118').at(-1)).toBe('Design signed off the copy');
});
