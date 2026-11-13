// The one row at the top on every platform (docs/ui-structure.md › Window
// chrome): each frame drawn with three tabs, then with more than fit, the
// way Develop › Window Frame previews it (RELAY_DEMO_FRAME), so a change
// that breaks one platform shows. Each test attaches its row's screenshot.

import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../app';
import { press, ready, show } from '../helpers';

const FRAMES = [
  {
    frame: 'macos',
    // The lights are the system's: their space is held, nothing drawn.
    controls: [] as string[],
    menu: false,
  },
  {
    frame: 'windows',
    controls: [
      'windows-caption-minimize',
      'windows-caption-maximize',
      'windows-caption-close',
    ],
    menu: true,
  },
  {
    frame: 'linux',
    controls: [
      'gnome-captions-minimize',
      'gnome-captions-maximize',
      'gnome-captions-close',
    ],
    menu: true,
  },
  { frame: 'linux-native', controls: [] as string[], menu: true },
] as const;

/** Three tabs: Inbox, My work, the Timesheet. */
async function threeTabs(page: Page) {
  await ready(page);
  await press(page, 'Mod+T');
  await show(page, 'myWork');
  await press(page, 'Mod+T');
  await show(page, 'timesheet');
  await expect(page.getByTestId('strip-tab')).toHaveCount(3);
}

async function shoot(page: Page, info: TestInfo, name: string) {
  const row = page.getByTestId('title-bar');
  await info.attach(name, {
    body: await row.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  });
}

for (const { frame, controls, menu } of FRAMES) {
  test.describe(`the ${frame} frame`, () => {
    test.use({ env: { RELAY_DEMO_FRAME: frame } });

    test('one row: controls, sidebar toggle, history, the tabs, +', async ({
      page,
    }, info) => {
      await threeTabs(page);
      const row = page.getByTestId('title-bar');
      for (const id of controls)
        await expect(row.getByTestId(id)).toBeVisible();
      await expect(row.getByTestId('app-menu-button')).toHaveCount(
        menu ? 1 : 0,
      );
      for (const id of [
        'history-nav-recent',
        'history-nav-back',
        'history-nav-forward',
        'tab-strip',
        'tab-strip-new',
      ]) {
        await expect(row.getByTestId(id)).toBeVisible();
      }
      // The tabs are centred in the row, and never drag the window.
      const centred = await row.evaluate((bar) => {
        const tab = bar.querySelector('[data-testid="strip-tab"]')!;
        const a = bar.getBoundingClientRect();
        const b = tab.getBoundingClientRect();
        const style = getComputedStyle(tab) as CSSStyleDeclaration & {
          webkitAppRegion?: string;
        };
        return {
          offset: Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)),
          region: style.webkitAppRegion ?? '',
        };
      });
      expect(centred.offset).toBeLessThanOrEqual(1);
      expect(centred.region).toBe('no-drag');
      await shoot(page, info, `${frame}-three-tabs`);
    });

    test('more tabs than fit: they shrink, then scroll, the controls stay', async ({
      page,
    }, info) => {
      await threeTabs(page);
      for (let i = 0; i < 12; i++) await press(page, 'Mod+T');
      const strip = page.getByTestId('tab-strip');
      expect(
        await strip.evaluate((el) => el.scrollWidth > el.clientWidth),
      ).toBe(true);
      for (const id of controls)
        await expect(page.getByTestId(id)).toBeInViewport();
      await expect(page.getByTestId('tab-strip-new')).toBeInViewport();
      await shoot(page, info, `${frame}-overflow`);
    });
  });
}
