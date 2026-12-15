import type { Locator } from '@playwright/test';
import { expect, test } from '../app';
import { openIssue, ready, resize, show } from '../helpers';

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
    .locator('[data-testid="sidebar-nav"][data-nav-id="inbox"]')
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
    await resize(app, page, width, 800);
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
  await resize(app, page, 1000, 420);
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

test("a narrow issue page shortens its trail's names and keeps its toolbar in reach", async ({
  app,
  page,
}) => {
  await ready(page);
  await openIssue(page, 'NW-118');
  await expect(page.getByTestId('issue-rail')).toBeVisible();
  const header = page.getByTestId('issue-header').first();
  const epic = header.getByTestId('issue-header-epic');
  const inside = async (part: Locator) => {
    const [bar, box] = [
      (await header.boundingBox())!,
      (await part.boundingBox())!,
    ];
    return box.x >= bar.x && box.x + box.width <= bar.x + bar.width + 0.5;
  };

  for (const width of [1400, 900, 700]) {
    await resize(app, page, width, 800);
    // The ⋯ and the last button shown stay whole inside the bar, so every
    // action is one click away.
    const more = header.getByTestId('issue-header-more');
    await expect(more).toBeVisible();
    expect(await inside(more)).toBe(true);
    expect(await inside(header.locator('[data-fold]:visible').last())).toBe(
      true,
    );
  }
  // Narrow, the epic's name gives way to "…" before the toolbar does.
  expect(
    await epic.evaluate((text) => text.scrollWidth > text.clientWidth),
  ).toBe(true);
  await expect(header.getByTestId('issue-header-key')).toBeVisible();
});
