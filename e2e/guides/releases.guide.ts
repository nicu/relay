// Releases (website/guide/releases.mdx, projects-epics-releases.mdx): the
// Releases page with the current release open, a release's page grouped by
// Readiness, and a project's roadmap.

import { group, northwind, ready, run, show } from '../helpers';
import { expect, test } from './shots';

test('releases, a release, and a project’s roadmap', async ({ page, shot }) => {
  await ready(page);
  await show(page, 'releases');
  // Folded at first: the current one opened, as a reader would.
  await group(page, '4.2').getByTestId('group-header-title').click();
  await expect(page.getByTestId('issue-row').first()).toBeVisible();
  await shot('releases/page');

  // Its page, across Northwind and Shipping, by Readiness.
  await group(page, '4.2').getByTestId('group-header-open').click();
  await expect(page.getByTestId('epic-title')).toHaveText('4.2');
  await run(page, 'issues.setDisplay', {
    view: 'release:#4.2',
    change: { grouping: 'readiness' },
  });
  // Nothing in 4.2 is blocked or unstarted: a list leaves those groups out.
  await expect(
    page
      .getByTestId('window-frame-main')
      .getByTestId('group-header-title')
      .first(),
  ).toHaveText('In review or QA');
  await shot('projects/release');

  // A project opens on its roadmap: a burn-up, then a row per epic.
  await northwind(page).click();
  await page.getByTestId('view-mode-switch-timeline').click();
  await expect(page.getByTestId('epic-burnup')).toBeVisible();
  await expect(page.getByTestId('timeline-row').first()).toBeVisible();
  await shot('projects/roadmap');
});
