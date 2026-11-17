import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import {
  issueRow,
  openIssue,
  press,
  ready,
  show,
  syncKnowledge,
} from '../helpers';

// An issue's Overlapping work (docs/plans/product-knowledge.md › 10) on the
// demo (src/main/demo/knowledge.ts), once Sync has indexed it: NW-250's
// fix changes the emails NW-247 (closed) changed; NW-248 (closed) changed the
// shared sender too.

/** NW-250's page, once its Overlapping work shows. */
async function bugPage(page: Page) {
  await ready(page);
  await syncKnowledge(page);
  await openIssue(page, 'NW-250');
  await expect(page.getByTestId('issue-tabs-files')).toBeVisible({
    timeout: 60_000,
  });
}

test('Overlapping work, the last tab: every issue list’s rows, grouped by status group, each with the file it shares', async ({
  page,
}) => {
  await bugPage(page);
  await expect(page.getByTestId('issue-tabs-files-count')).toHaveText('2');
  await page.getByTestId('issue-tabs-files').click();
  const thread = page.getByTestId('issue-thread');
  // The shared issue view: its rows, its groups and its View menu.
  await expect(thread.getByTestId('issue-row')).toHaveCount(2);
  // NW-247 changed both files NW-250's commit changes: its pill names the
  // rarer one (three issues changed send.ts, two emails.ts) and one more.
  await expect(
    thread.locator('[data-testid="issue-row"][data-issue-key="NW-247"]'),
  ).toContainText('emails.ts +1');
  await expect(thread.getByTestId('issues-view-toolbar')).toBeVisible();
  // The rail no longer has it, nor a retest list or a comment for QA.
  // Both are closed work (NW-247 and NW-248, known to product knowledge
  // though no list stores them): one group, by status group.
  await expect(thread.getByTestId('group-header-title')).toHaveCount(1);
  await expect(thread.getByTestId('group-header-title')).toContainText('Done');
});

test('a row of the panel’s Overlapping work only selects: the panel keeps its issue', async ({
  page,
}) => {
  await bugPage(page);
  await show(page, 'myWork');
  await issueRow(page, 'NW-250').click();
  const panel = page.getByTestId('issue-panel');
  await panel.getByTestId('issue-tabs-files').click();
  const overlap = panel
    .getByTestId('issue-thread')
    .locator('[data-testid="issue-row"][data-issue-key="NW-247"]');
  await overlap.click();
  await expect(
    panel.getByRole('treeitem').filter({
      has: page.locator('[data-testid="issue-row"][data-issue-key="NW-247"]'),
    }),
  ).toHaveAttribute('aria-selected', 'true');
  // My work's open issue, and so the panel, is still NW-250, its tab with it.
  await expect(issueRow(page, 'NW-250')).toBeVisible();
  await expect(
    panel.getByTestId('issue-thread').getByTestId('issue-row'),
  ).toHaveCount(2);
});

test('coming back to an issue shows the tab last chosen on it', async ({
  page,
}) => {
  await bugPage(page);
  await page.getByTestId('issue-tabs-files').click();
  await openIssue(page, 'NW-118');
  // Back past My work (where NW-118 was opened from) to NW-250.
  await press(page, 'Mod+[');
  await press(page, 'Mod+[');
  await expect(page.getByTestId('issue-page-header-key')).toHaveText('NW-250');
  await expect(
    page.getByTestId('issue-thread').getByTestId('issue-row'),
  ).toHaveCount(2);
});

/**
 * Scrolls the thread's first group header past the tabs (room made below
 * the thread first: the demo's list is short).
 */
function scrollPastHeader(page: Page, within: string | null) {
  return page.evaluate((within) => {
    const root = within
      ? document.querySelector(`[data-testid="${within}"]`)!
      : document;
    const thread = root.querySelector('[data-testid="issue-thread"]')!;
    const room = document.createElement('div');
    room.style.cssText = 'height: 3000px; flex: none';
    thread.parentElement!.appendChild(room);
    let scroller = thread.parentElement;
    while (
      scroller &&
      !(
        /auto|scroll/.test(getComputedStyle(scroller).overflowY) &&
        scroller.scrollHeight > scroller.clientHeight + 1
      )
    )
      scroller = scroller.parentElement;
    scroller!.dataset.probeScroller = 'true';
    const top = scroller!.getBoundingClientRect().top;
    const header = thread.querySelector('[data-testid="group-header"]')!;
    scroller!.scrollTop += header.getBoundingClientRect().top - top + 40;
  }, within);
}

/** How far the stuck header starts below where the tabs end (0: flush). */
function headerGap(page: Page, within: string | null) {
  return page.evaluate((within) => {
    const root = within
      ? document.querySelector(`[data-testid="${within}"]`)!
      : document;
    const scroller = root.querySelector('[data-probe-scroller]')!;
    const top = scroller.getBoundingClientRect().top;
    const tabsEnd =
      root.querySelector('[data-testid="issue-tabs"]')!.getBoundingClientRect()
        .bottom - top;
    const starts = [
      ...root.querySelectorAll(
        '[data-testid="issue-thread"] [data-testid="group-header"]',
      ),
    ]
      .map((one) => one.getBoundingClientRect().top - top)
      .filter((at) => at >= 0);
    return starts.length ? Math.round(Math.min(...starts) - tabsEnd) : null;
  }, within);
}

test('Overlapping work’s group header sticks right under the tabs, nothing showing above it', async ({
  page,
}) => {
  await bugPage(page);
  await page.getByTestId('issue-tabs-files').click();
  await page
    .getByTestId('issue-thread')
    .getByTestId('issue-row')
    .first()
    .waitFor();
  await scrollPastHeader(page, null);
  await expect.poll(() => headerGap(page, null)).toBe(0);

  await show(page, 'myWork');
  await issueRow(page, 'NW-250').click();
  const panel = page.getByTestId('issue-panel');
  await panel.getByTestId('issue-tabs-files').click();
  await panel
    .getByTestId('issue-thread')
    .getByTestId('issue-row')
    .first()
    .waitFor();
  await scrollPastHeader(page, 'issue-panel');
  await expect.poll(() => headerGap(page, 'issue-panel')).toBe(0);
});

test('an Overlapping work row expands to one reason per row: each file both changed', async ({
  page,
}) => {
  await bugPage(page);
  await page.getByTestId('issue-tabs-files').click();
  const thread = page.getByTestId('issue-thread');
  const reasons = thread.locator(
    '[data-testid="issue-row-reason"][data-issue-key="NW-247"]',
  );
  await expect(reasons).toHaveCount(0);
  const toggle = thread
    .locator('[data-testid="issue-row"][data-issue-key="NW-247"]')
    .getByTestId('issue-row-reasons');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // The rarer file first: only NW-247 and NW-250 changed emails.ts.
  await expect(reasons).toHaveText([
    'Both changed src/suppliers/emails.ts · no other issue did',
    'Both changed src/emails/send.ts · 3 issues did',
  ]);
  await toggle.click();
  await expect(reasons).toHaveCount(0);
});
