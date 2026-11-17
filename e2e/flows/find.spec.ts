import type { Page } from '@playwright/test';
import { expect, test } from '../app';
import { openIssue, press, ready, setPreference, show } from '../helpers';

/** The text of the current match, or null when nothing is marked. */
const currentMatch = (page: Page) =>
  page.evaluate(() => {
    const current = CSS.highlights.get('find-current');
    const [range] = current ? [...current] : [];
    return range instanceof Range ? range.toString() : null;
  });

const anyMarked = (page: Page) =>
  page.evaluate(
    () =>
      CSS.highlights.has('find-match') || CSS.highlights.has('find-current'),
  );

test('⌘F finds text on a page, steps through it, and clears on Esc', async ({
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  const bar = page.getByTestId('find-bar');
  const input = page.getByTestId('find-input');
  const count = page.getByTestId('find-count');

  await press(page, 'Mod+F');
  await expect(bar).toBeVisible();
  await expect(input).toBeFocused();

  // Every row's key starts NW-1: several matches, the first one current.
  await input.fill('nw-1');
  await expect(count).toHaveText(/^1 of \d+$/);
  const total = Number((await count.textContent())?.split(' of ')[1]);
  expect(total).toBeGreaterThan(1);
  expect(await currentMatch(page)).toBe('NW-1');

  // ↵ the next, ⇧↵ the previous, ⌘G the next again.
  await page.keyboard.press('Enter');
  await expect(count).toHaveText(`2 of ${total}`);
  await page.keyboard.press('Shift+Enter');
  await expect(count).toHaveText(`1 of ${total}`);
  await press(page, 'Mod+G');
  await expect(count).toHaveText(`2 of ${total}`);

  await input.fill('zz-nothing-here');
  await expect(count).toHaveText('No results');

  // Esc: the bar goes, and so do its marks.
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  expect(await anyMarked(page)).toBe(false);

  // ⌘F again: the last query, selected to type over.
  await press(page, 'Mod+F');
  await expect(input).toHaveValue('zz-nothing-here');
  await page.keyboard.type('Price list');
  await expect(count).toHaveText(/^1 of \d+$/);
});

test('a match the page cuts off slides into sight, and the bar quotes its line', async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // The side panel kept beside the list (it hides while empty otherwise),
  // and the window narrow enough that the row's summary ends in "…".
  await setPreference(page, 'panelAutoHide', false);
  await expect(page.getByTestId('empty-panel')).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
    window?.setSize(640, 800);
  });
  await page.waitForTimeout(100);

  await press(page, 'Mod+F');
  await page.getByTestId('find-input').fill('off by a cent');
  await expect(page.getByTestId('find-count')).toHaveText(/^1 of \d+$/);
  await expect(page.getByTestId('find-quote')).toContainText(
    'Supplier invoice totals off by a cent',
  );

  // The match is inside every box that cuts text off around it.
  const inSight = await page.evaluate(() => {
    const [range] = [...(CSS.highlights.get('find-current') ?? [])];
    if (!(range instanceof Range)) return false;
    const at = range.getBoundingClientRect();
    for (
      let el = range.startContainer.parentElement;
      el && !el.hasAttribute('data-find-region');
      el = el.parentElement
    ) {
      if (getComputedStyle(el).overflowX !== 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (at.left < box.left - 1 || at.right > box.right + 1) return false;
    }
    return true;
  });
  expect(inSight).toBe(true);

  // Closing puts the line back as it was, its "…" again.
  await page.keyboard.press('Escape');
  expect(
    await page.evaluate(
      () => document.querySelectorAll('[data-find-slid]').length,
    ),
  ).toBe(0);
});

test('find follows the page it is on', async ({ page }) => {
  await ready(page);
  await openIssue(page, 'NW-118');

  await press(page, 'Mod+F');
  await page.getByTestId('find-input').fill('bad currencies');
  await expect(page.getByTestId('find-count')).toHaveText(/^1 of \d+$/);
  expect((await currentMatch(page))?.toLowerCase()).toBe('bad currencies');

  // Another page under the open bar: searched again. (My work would show
  // NW-118 in its side panel, so another issue.)
  await openIssue(page, 'NW-112');
  await expect(page.getByTestId('find-count')).toHaveText('No results');
});

test('find steps through a long comment thread, rows out of sight too', async ({
  app,
  page,
}) => {
  await ready(page);
  // Short, so most of the thread's rows are out of the DOM.
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
    window?.setSize(900, 420);
  });
  await openIssue(page, 'NW-118');
  const total = 12;
  for (let n = 1; n <= total; n++) {
    await page.getByTestId('editor-comment').click();
    await page.keyboard.type(`Lookout ${n}: checked again`);
    await page.getByTestId('issue-composer-comment').click();
    await expect(
      page.getByTestId('comment').filter({ hasText: `Lookout ${n}:` }),
    ).toHaveCount(1);
  }
  await page.getByTestId('issue-panel').evaluate((panel) => {
    for (const el of panel.querySelectorAll('*')) el.scrollTop = 0;
  });
  // Precondition: some of them aren't drawn at all.
  await expect(
    page.getByTestId('comment').filter({ hasText: 'Lookout' }),
  ).not.toHaveCount(total);

  await press(page, 'Mod+F');
  const count = page.getByTestId('find-count');
  await page.getByTestId('find-input').fill('lookout');
  // Every comment's match is counted, drawn or not.
  await expect(count).toHaveText(new RegExp(`^\\d+ of ${total}$`));
  const start = Number((await count.textContent())?.split(' of ')[0]);

  // ↵ walks them all in order, each brought into sight, and wraps round.
  const inSight = () =>
    page.evaluate(() => {
      const [range] = [...(CSS.highlights.get('find-current') ?? [])];
      if (!(range instanceof Range)) return null;
      const at = range.getBoundingClientRect();
      const shown = at.top >= 0 && at.bottom <= window.innerHeight;
      return shown ? range.toString().toLowerCase() : 'out of sight';
    });
  for (let step = 1; step <= total; step++) {
    await page.keyboard.press('Enter');
    const n = ((start - 1 + step) % total) + 1;
    await expect(count).toHaveText(`${n} of ${total}`);
    await expect.poll(inSight).toBe('lookout');
  }
});

test('⌘F in Settings is its search, not the page’s', async ({ page }) => {
  await ready(page);
  await press(page, 'Mod+,');
  const search = page.getByRole('textbox', { name: 'Search settings' });
  // It opens focused: move away, so ⌘F has something to do.
  await expect(search).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(search).not.toBeFocused();

  await press(page, 'Mod+F');
  await expect(search).toBeFocused();
  await expect(page.getByTestId('find-bar')).toBeHidden();
});
