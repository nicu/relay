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
  const [g, c] = [
    (await glyph.boundingBox())!,
    (await projectCount.boundingBox())!,
  ];
  expect(Math.abs(g.x + g.width - (c.x + c.width))).toBeLessThan(1);

  // Opened, the project keeps its count; hovered, its toggle comes before it.
  await project.hover();
  await project.getByTestId('sidebar-project-expand-all').click();
  await expect(page.getByTestId('sidebar-epic').first()).toBeVisible();
  await expect(projectCount).toBeVisible();
  const [t, n] = [
    (await project.getByTestId('sidebar-project-collapse-all').boundingBox())!,
    (await projectCount.boundingBox())!,
  ];
  expect(t.x + t.width).toBeLessThanOrEqual(n.x);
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
