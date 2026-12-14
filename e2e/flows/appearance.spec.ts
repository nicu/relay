import type { ElectronApplication, Page } from '@playwright/test';
import { expect, relaunch, test } from '../app';
import { press, ready } from '../helpers';

/** A colour token as the page draws it, in hex. */
const token = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    const pixel = document.createElement('canvas').getContext('2d');
    if (!pixel) return resolved;
    pixel.fillStyle = resolved;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  }, name);

/** An element's colour (`color` or `backgroundColor`) as RGB, however CSS states it. */
const rgbOf = (
  locator: ReturnType<Page['getByTestId']>,
  property: 'color' | 'backgroundColor',
) =>
  locator.evaluate((el, property) => {
    const pixel = document.createElement('canvas').getContext('2d')!;
    pixel.fillStyle = getComputedStyle(el)[property];
    pixel.fillRect(0, 0, 1, 1);
    return Array.from(pixel.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }, property);

/** A theme's card in Settings › Appearance. */
const themeCard = (page: Page, id: 'dark' | 'light' | 'custom') =>
  page.locator(`[data-testid="settings-theme"][data-theme-id="${id}"]`);

async function openAppearance(page: Page) {
  await press(page, 'Mod+,');
  await page
    .locator('[data-testid="settings-nav-item"][data-section-id="appearance"]')
    .click();
}

/** The main window's own background, behind the page while it resizes. */
const windowBackground = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((win) => win.isVisible())
      .map((win) => win.getBackgroundColor().toLowerCase()),
  );

test('a background picked for each mode colours every surface, the window too, and a restart keeps it', async ({
  app,
  page,
  folder,
  env,
}) => {
  await ready(page);
  await openAppearance(page);
  await themeCard(page, 'dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Graphite, as Dark always was.
  await expect(
    page.getByTestId('background-picker-dark-graphite'),
  ).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => token(page, '--desk')).toBe('#121213');
  const graphiteSide = await token(page, '--side');
  // The old Graphite's look: its title row and sidebar one tone.
  expect(graphiteSide).toBe('#232325');
  await expect.poll(() => token(page, '--frame')).toBe('#232325');
  // The right panel Darker: the frame a step under, so the panel reads
  // above it; Same again: the sidebar's tone.
  await page
    .getByRole('radiogroup', { name: 'Side panel tone' })
    .getByRole('radio', { name: 'Darker' })
    .click();
  await expect.poll(() => token(page, '--frame')).toBe('#1e1e20');
  await page
    .getByRole('radiogroup', { name: 'Side panel tone' })
    .getByRole('radio', { name: 'Same' })
    .click();
  await expect.poll(() => token(page, '--frame')).toBe('#232325');

  // Pure black: the desk is black, and everything above it darker than on
  // Graphite, still apart from each other.
  await page.getByTestId('background-picker-dark-pure-black').click();
  await expect.poll(() => token(page, '--desk')).toBe('#000000');
  const side = await token(page, '--side');
  const area = await token(page, '--area');
  expect(side < graphiteSide).toBe(true);
  expect(area > side).toBe(true);
  // Any background: the frame is its sidebar's tone.
  expect(await token(page, '--frame')).toBe(side);
  // The window's own background is its frame's.
  const frame = await token(page, '--frame');
  await expect
    .poll(async () =>
      (await windowBackground(app)).some((hex) => hex.endsWith(frame.slice(1))),
    )
    .toBe(true);

  // Its presets only: any other colour is the Custom theme's.
  await expect(page.getByTestId('background-picker-dark-custom')).toHaveCount(
    0,
  );

  // Light keeps its own: Blush's page.
  await themeCard(page, 'light').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => token(page, '--area')).toBe('#fbfbfc');
  await page.getByTestId('background-picker-light-blush').click();
  await expect.poll(() => token(page, '--area')).toBe('#fdf1f1');

  // A restart opens on both.
  await app.close();
  const { app: again, page: next } = await relaunch(folder, env);
  try {
    await expect(next.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => token(next, '--area')).toBe('#fdf1f1');
    await openAppearance(next);
    // Picking a Dark background shows it: the theme turns Dark, and back.
    await next.getByTestId('background-picker-dark-plum').click();
    await expect(next.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => token(next, '--desk')).toBe('#15101c');
    await next.getByTestId('background-picker-light-lilac').click();
    await expect(next.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => token(next, '--area')).toBe('#f6f2fd');
  } finally {
    await again.close();
  }
});

test('contrast spreads the surfaces, and Custom draws the page and the frame as picked, their text following', async ({
  page,
}) => {
  await ready(page);
  await openAppearance(page);
  await themeCard(page, 'dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Contrast up: the page's surfaces stand further from the desk.
  const before = await token(page, '--widget');
  const slider = page.getByTestId('slider-contrast');
  await slider.fill('100');
  await expect.poll(() => token(page, '--widget')).not.toBe(before);
  expect((await token(page, '--widget')) > before).toBe(true);

  // Custom: its colour rows show, the mode backgrounds go.
  await expect(page.getByTestId('frame-picker')).toHaveCount(0);
  await themeCard(page, 'custom').click();
  await expect(page.getByTestId('background-picker-dark')).toHaveCount(0);
  await slider.fill('50');
  // A light frame takes dark text.
  await page.getByTestId('frame-picker-peach').click();
  await expect(page.locator('html')).toHaveAttribute('data-frame', 'custom');
  const bar = page.getByTestId('title-bar');
  await expect
    .poll(() => rgbOf(bar, 'backgroundColor'))
    .toEqual([255, 181, 153]);
  expect(Math.max(...(await rgbOf(bar, 'color')))).toBeLessThan(80);

  // The page is the colour typed, exactly, its text by its lightness: a
  // mid grey reads as Dark, light text on it; a lighter one as Light.
  const main = page.getByTestId('window-frame-main');
  const field = page.getByRole('textbox', { name: 'Page colour' });
  await field.fill('#656674');
  await field.blur();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => token(page, '--area')).toBe('#656674');
  expect(Math.min(...(await rgbOf(main, 'color')))).toBeGreaterThan(200);
  await field.fill('#9c9eb1');
  await field.blur();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => token(page, '--area')).toBe('#9c9eb1');
  expect(Math.max(...(await rgbOf(main, 'color')))).toBeLessThan(80);
});

test('below full opacity the frame turns to tinted glass over the system’s, the page’s card staying solid', async ({
  app,
  page,
}) => {
  await ready(page);
  await openAppearance(page);
  const slider = page.getByTestId('slider-frameOpacity');
  // Linux puts no glass behind a window: the row isn't offered there.
  if (process.platform === 'linux') {
    await expect(slider).toHaveCount(0);
    return;
  }
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'off');
  const alpha = (testId: string) =>
    page
      .getByTestId(testId)
      .evaluate((el) => getComputedStyle(el).backgroundColor);

  await slider.fill('40');
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'on');
  // The frame is its colour at 40%, painted once: the sidebar lets the
  // ground's tint through rather than doubling it.
  await expect.poll(() => alpha('title-bar')).toMatch(/\/ 0\.4\)|, 0\.4\)/);
  expect(await alpha('window-frame-sidebar')).toMatch(
    /rgba\(0, 0, 0, 0\)|transparent/,
  );
  // The window's own background clears for the glass behind it.
  await expect
    .poll(() => windowBackground(app))
    .toContainEqual(expect.stringMatching(/^#00/));

  // A light custom frame, all glass: its text follows what shows (the
  // glass), not the frame's colour, so it stands off it either way.
  await themeCard(page, 'custom').click();
  await page.getByTestId('frame-picker-peach').click();
  await slider.fill('0');
  const lightness = (rgb: number[]) => (rgb[0] + rgb[1] + rgb[2]) / 3;
  const under = await token(page, '--glass-under');
  const glassL = lightness(
    [1, 3, 5].map((i) => parseInt(under.slice(i, i + 2), 16)),
  );
  await expect
    .poll(async () =>
      Math.abs(
        lightness(await rgbOf(page.getByTestId('title-bar'), 'color')) - glassL,
      ),
    )
    .toBeGreaterThan(100);

  // Back to full: solid again.
  await slider.fill('100');
  await expect(page.locator('html')).toHaveAttribute('data-glass', 'off');
  await expect
    .poll(() => windowBackground(app))
    .not.toContainEqual(expect.stringMatching(/^#00/));
});
