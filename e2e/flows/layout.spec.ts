import type { Locator } from '@playwright/test';
import { expect, test } from '../app';
import { ready, show } from '../helpers';

/** How far a row's count ends from the row's own right edge. */
const inset = async (row: Locator, count: Locator) => {
  const [a, b] = [(await row.boundingBox())!, (await count.boundingBox())!];
  return a.x + a.width - (b.x + b.width);
};

test("the sidebar's counts end in one column, the selected row's too", async ({
  page,
}) => {
  await ready(page);
  // The demo's one project starts open, its epics under it: one picked.
  const epic = page
    .locator('[data-testid="sidebar-epic"]')
    .filter({ has: page.getByTestId('sidebar-epic-trailing') })
    .first();
  await epic.click();
  await page.mouse.move(0, 0);
  const epicInset = await inset(
    epic,
    epic.getByTestId('sidebar-epic-trailing'),
  );

  // Hovered, it keeps its count.
  await epic.hover();
  await expect(epic.getByTestId('sidebar-epic-trailing')).toBeVisible();

  // Folded, the project shows its count, hovered too.
  const project = page.getByTestId('sidebar-project').first();
  await project.locator('[data-fold]').click();
  // The cursor elsewhere, as with the mouse: a row with it shows its actions.
  await page
    .locator('[data-testid="sidebar-nav"][data-nav-id="needs-me"]')
    .click();
  await page.mouse.move(0, 0);
  const projectCount = project.getByTestId('sidebar-project-trailing');
  await expect(projectCount).toBeVisible();
  await project.hover();
  await expect(projectCount).toBeVisible();
  await page.mouse.move(0, 0);
  expect(
    Math.abs((await inset(project, projectCount)) - epicInset),
  ).toBeLessThan(1);

  // The heading's toggle: its glyph's box ends in the counts' column.
  const heading = page.locator(
    '[data-testid="sidebar-heading"][data-section="epics"]',
  );
  await heading.hover();
  const glyph = heading
    .getByTestId('sidebar-heading-expand-all')
    .locator('svg');
  // Hover actions draw once the row knows it's hovered: wait for the glyph,
  // as boundingBox doesn't.
  await expect(glyph).toBeVisible();
  const [g, c] = [
    (await glyph.boundingBox())!,
    (await projectCount.boundingBox())!,
  ];
  expect(Math.abs(g.x + g.width - (c.x + c.width))).toBeLessThan(1);

  // Opened, the project keeps its count, in the column.
  await project.locator('[data-fold]').click();
  await expect(page.getByTestId('sidebar-epic').first()).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(projectCount).toBeVisible();
  const n = (await projectCount.boundingBox())!;
  expect(Math.abs(n.x + n.width - (c.x + c.width))).toBeLessThan(1);
});

test("a narrow window keeps the activity lanes' counts clear of their dots", async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'activity');
  const lane = page.getByTestId('activity-lane').first();
  await expect(lane).toBeVisible();

  for (const width of [1400, 900, 700]) {
    await app.evaluate(({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
      window?.setSize(size, 800);
    }, width);
    await page.waitForTimeout(100);
    const heat = (await lane.getByTestId('activity-lane-heat').boundingBox())!;
    const count = (await lane
      .getByTestId('activity-lane-count')
      .boundingBox())!;
    expect(count.x).toBeGreaterThanOrEqual(heat.x + heat.width);
  }
});

test('a group header stays at the top while its rows scroll under it', async ({
  app,
  page,
}) => {
  await ready(page);
  await show(page, 'myWork');
  // Short enough that My work's first group scrolls.
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.isVisible());
    window?.setSize(1000, 420);
  });
  await page.waitForTimeout(100);
  const list = page
    .getByTestId('window-frame-main')
    .locator('[role="tree"][data-page-keys]');
  const header = list.getByTestId('group-header').first();
  await expect(header).toBeVisible();
  const title = await header.getByTestId('group-header-title').textContent();
  const at = async () => {
    const [box, top] = [await list.boundingBox(), await header.boundingBox()];
    return Math.round(top!.y - box!.y);
  };
  const before = await at();

  // Scrolled past it, the browser holds it where it was: no frame of the
  // scroll waits for the page to place it.
  const scrolled = await list.evaluate((element) => {
    element.scrollTop = 60;
    return element.scrollTop;
  });
  expect(scrolled).toBe(60);
  expect(await at()).toBe(before);
  await expect(header.getByTestId('group-header-title')).toHaveText(title!);
});
