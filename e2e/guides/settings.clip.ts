// Everyone's basics (docs/plans/docs-tutorials.md › Getting started): a
// look around the window on a first run, Settings and its search, the
// themes, glass, the font size, and a second Jira account. The clips of
// website/guide/settings-tutorial.mdx. One test per clip, so one that
// breaks leaves the others made.

import type { Page } from '@playwright/test';
import { issueRow, ready, show } from '../helpers';
import { type Clip, expect, test } from './clips';

/** A section of Settings' sidebar, by its id. */
const section = (page: Page, id: string) =>
  page.locator(`[data-testid="settings-nav-item"][data-section-id="${id}"]`);

/** A row of a Settings page, by its id (`appearance.fontSize`). */
const settingRow = (page: Page, id: string) =>
  page.locator(`[data-setting-row="${id}"]`);

/** A theme's card in Settings › Appearance. */
const themeCard = (page: Page, id: 'dark' | 'light' | 'custom') =>
  page.locator(`[data-testid="settings-theme"][data-theme-id="${id}"]`);

/** Settings › Appearance, opened as a person does: ⌘, then its section. */
async function clipAppearance(page: Page, clip: Clip) {
  await clip.keys('Mod+,');
  await clip.click(section(page, 'appearance'));
  await expect(themeCard(page, 'light')).toBeVisible();
}

// A first run: what's where in the window, on My work.
test('a look around the window', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');

  await clip.record('start/window', async () => {
    await clip.caption('New to Relay? Here’s a quick tour of its window.');
    await clip.spotlight(page.getByTestId('window-frame-sidebar'));
    await clip.caption(
      'On the left is the sidebar, with your pages, projects and epics.',
    );
    await clip.spotlight(page.getByTestId('tab-strip'));
    await clip.caption(
      'Along the top are tabs, like a web browser’s, to keep pages open.',
    );
    await clip.spotlight(page.getByTestId('window-frame-main'));
    await clip.caption(
      'The rest is the page you’re on, My work: your open Jira issues.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'To look at an issue without leaving the list, select it and press Space.',
      { flash: issueRow(page, 'NW-118'), label: 'NW-118' },
    );
    await clip.click(issueRow(page, 'NW-118'));
    await clip.keys('Space');
    await expect(page.getByTestId('issue-panel-header')).toBeVisible();
    await clip.spotlight(page.getByTestId('issue-panel-header'));
    await clip.caption(
      'The issue opens in a panel beside the list, and the list stays put.',
    );
    await clip.caption(
      'Relay calls this quick look a peek: you never lose your place.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Need more room? Press ⌘\\ to fold the sidebar into a narrow strip.',
      { flash: page.getByTestId('window-frame-sidebar'), label: 'Sidebar' },
    );
    await clip.keys('Mod+\\');
    await expect(page.getByTestId('window-frame-sidebar')).toHaveClass(/rail/);
    await clip.beat();
    await clip.caption('Press ⌘\\ again to bring the full sidebar back.');
    await clip.keys('Mod+\\');
    await expect(page.getByTestId('window-frame-sidebar')).not.toHaveClass(
      /rail/,
    );
    await clip.caption(
      'The sidebar takes you places, tabs keep them open, and a peek shows an issue.',
    );
  });
});

// Notifications at night: where's the setting for that?
test('Settings and its search', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');

  await clip.record('settings/search', async () => {
    await clip.caption(
      'You’d like Relay to stop notifying you at night. Where’s that setting?',
    );
    await clip.caption('Press ⌘, to open Relay’s Settings from anywhere.');
    await clip.keys('Mod+,');
    const search = page.getByRole('textbox', { name: 'Search settings' });
    await expect(search).toBeFocused();
    await clip.caption('Settings opens with its search box ready to type in.', {
      flash: search,
      label: 'Search settings',
    });
    await clip.type('quiet');
    const found = page.locator(
      '[data-testid="settings-result"][data-row-id="notifications.quietHours"]',
    );
    await expect(found).toBeVisible();
    await clip.spotlight(found);
    await clip.caption(
      'Typing “quiet” is enough to find the right setting, Quiet hours.',
    );
    await clip.spotlight(null);
    await clip.click(found);
    const row = settingRow(page, 'notifications.quietHours');
    await expect(row).toBeInViewport();
    await clip.spotlight(row);
    await clip.caption(
      'Picking the result jumps straight to the Quiet hours setting.',
    );
    await clip.caption(
      'During quiet hours, notifications wait, then arrive together afterwards.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Press Esc to clear the search, and Esc again to leave Settings.',
    );
    await clip.keys('Escape');
    await clip.keys('Escape');
    await expect(page.getByTestId('settings-back')).toBeHidden();
    await clip.caption('Any setting in Relay is just a few letters away.');
  });
});

// Late evenings: a darker window, then back to light.
test('themes', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');

  await clip.record('settings/themes', async () => {
    await clip.caption('Working late? A darker window is easier on the eyes.');
    await clipAppearance(page, clip);
    await clip.caption(
      'In Settings, the Appearance section offers a light theme, a dark one, or your own.',
      { flash: [themeCard(page, 'light'), themeCard(page, 'dark')] },
    );
    await clip.click(themeCard(page, 'dark'));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await clip.caption('Picking Dark switches the whole app at once.', {
      flash: themeCard(page, 'dark'),
      label: 'Dark',
    });
    const black = page.getByTestId('background-picker-dark-pure-black');
    await clip.spotlight(black);
    await clip.caption(
      'The dark theme has a few backgrounds to choose from, such as Pure black.',
    );
    await clip.spotlight(null);
    await clip.click(black);
    await clip.beat();
    await clip.caption(
      'Switching back to Light, the light theme keeps a background of its own.',
      { flash: themeCard(page, 'light'), label: 'Light' },
    );
    await clip.click(themeCard(page, 'light'));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await clip.click(page.getByTestId('background-picker-light-cream'));
    await clip.caption('For daytime, a soft Cream background.', {
      flash: page.getByTestId('background-picker-light-cream'),
      label: 'Cream',
    });
    await clip.beat();
    const contrast = page.getByTestId('slider-contrast');
    await clip.spotlight(contrast);
    await clip.caption(
      'The Contrast slider makes the window’s surfaces stand further apart.',
    );
    await clip.spotlight(null);
    await clip.point(contrast);
    await contrast.fill('80');
    await clip.beat(900);
    await clip.caption(
      'Light and dark each remember their own look, for day and for night.',
    );
  });
});

// Glass: a frame you can see your desktop through. The demo's drawn Mac
// frame keeps the Mac's glass (resolveWindowFrame), traffic lights and all.
test('glass window', async ({ page, clip }) => {
  // Linux puts no glass behind a window: the row isn't offered there; the
  // clip is the Mac's (the page is checked to be drawn as macOS).
  test.skip(process.platform !== 'darwin', 'The Mac’s glass');
  await ready(page);
  await show(page, 'myWork');
  const slider = page.getByTestId('slider-frameOpacity');

  await clip.record('settings/glass', async () => {
    await clip.caption(
      'Would you like your desktop to show through the edges of Relay’s window?',
    );
    await clipAppearance(page, clip);
    await clip.spotlight(settingRow(page, 'appearance.frameOpacity'));
    await clip.caption(
      'In Settings, under Appearance, Frame opacity sets how solid the window’s frame is.',
    );
    await clip.spotlight(null);
    await clip.point(slider);
    await slider.fill('40');
    await expect(page.locator('html')).toHaveAttribute('data-glass', 'on');
    await clip.caption('Below full, the frame turns into tinted glass.', {
      flash: slider,
      label: 'Frame opacity',
    });
    await clip.spotlight(page.getByTestId('window-frame-sidebar'));
    await clip.caption(
      'The sidebar and title row turn to tinted glass. On your Mac, the desktop shows through them.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Sliding Frame opacity back to full makes the frame solid again.',
      { flash: slider },
    );
    await clip.point(slider);
    await slider.fill('100');
    await expect(page.locator('html')).toHaveAttribute('data-glass', 'off');
    await clip.caption('Glass or solid, a single slider decides.');
  });
});

// A big screen, small text: make it bigger.
test('font size', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  const sizes = page.locator(
    '[data-testid="settings-select"][data-label="Font size"]',
  );

  await clip.record('settings/font-size', async () => {
    await clip.caption(
      'A big screen, and the text looks small? You can make it bigger.',
    );
    await clipAppearance(page, clip);
    await clip.spotlight(settingRow(page, 'appearance.fontSize'));
    await clip.caption(
      'In Settings, under Appearance, Font size offers five sizes, from Smaller to Larger.',
    );
    await clip.spotlight(null);
    await clip.click(sizes);
    await clip.click(page.getByTestId('menu-item-large'));
    await expect(page.locator('html')).toHaveAttribute('data-font-size', '14');
    await clip.caption(
      'At Large, every page in Relay grows with it, lists and all.',
      { flash: sizes, label: 'Font size' },
    );
    await clip.beat();
    await clip.caption('Easier on the eyes, in a single click.');
  });
});

// Two demo accounts (docs/plans/multi-account.md › Demo mode): the fake
// Jira's site, shown first, and Acme, signed in with its own three issues.
const twoAccounts = test.extend({
  env: async ({ env }, use) => use({ ...env, RELAY_DEMO_ACCOUNTS: '2' }),
});

// A second client's Jira, in the same app.
twoAccounts('several Jira accounts', async ({ page, clip }) => {
  await ready(page);
  await show(page, 'myWork');
  const switcher = page.getByTestId('account-switcher');

  await clip.record('start/accounts', async () => {
    await clip.caption(
      'Working for two clients, each with their own Jira site? One Relay window handles both.',
    );
    await clip.spotlight(switcher);
    await clip.caption(
      'The account switcher, at the top of the sidebar, shows which Jira site you’re on.',
    );
    await clip.spotlight(null);
    await clip.caption(
      'Open the account switcher and pick the other site, Acme.',
      {
        flash: switcher,
      },
    );
    await clip.click(switcher);
    await clip.click(page.getByTestId('menu-item-acme-demo'));
    await expect(switcher).toContainText('acme-demo');
    await clip.keys('g');
    await clip.keys('m');
    await expect(issueRow(page, 'ACME-1')).toBeVisible();
    await clip.caption(
      'My work, the list of your open issues, now shows Acme’s own issues.',
      { flash: issueRow(page, 'ACME-1'), label: 'ACME-1' },
    );
    await clip.beat();
    await clip.caption(
      'Switching back to the first site works the same way, from the account switcher.',
      { flash: switcher },
    );
    await clip.click(switcher);
    await clip.click(
      page
        .locator('[data-testid^="menu-item-"]')
        .filter({ hasText: '127.0.0.1' })
        .first(),
    );
    await clip.keys('g');
    await clip.keys('m');
    await expect(issueRow(page, 'NW-118')).toBeVisible();
    await clip.caption('The first site’s issues are just as you left them.', {
      flash: issueRow(page, 'NW-118'),
      label: 'NW-118',
    });
    await clip.caption('Two Jira sites in one window, with nothing mixed up.');
  });
});
