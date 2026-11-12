import { _electron as electron, type Page } from '@playwright/test';
import { expect, mainWindow, test } from '../app';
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

async function openAppearance(page: Page) {
  await press(page, 'Mod+,');
  await page
    .locator('[data-testid="settings-nav-item"][data-section-id="appearance"]')
    .click();
}

/** The main window's own background, behind the page while it resizes. */
const windowBackground = (app: Parameters<typeof mainWindow>[0]) =>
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
  await page.getByTestId('theme-card-dark').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Graphite, as Dark always was.
  await expect(
    page.getByTestId('background-picker-dark-graphite'),
  ).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => token(page, '--desk')).toBe('#121213');
  const graphiteSide = await token(page, '--side');

  // Pure black: the desk is black, and everything above it darker than on
  // Graphite, still apart from each other.
  await page.getByTestId('background-picker-dark-pure-black').click();
  await expect.poll(() => token(page, '--desk')).toBe('#000000');
  const side = await token(page, '--side');
  const area = await token(page, '--area');
  expect(side < graphiteSide).toBe(true);
  expect(area > side).toBe(true);
  await expect
    .poll(async () =>
      (await windowBackground(app)).some((hex) => hex.endsWith(area.slice(1))),
    )
    .toBe(true);

  // Any colour, typed.
  const field = page.getByRole('textbox', { name: 'Dark background colour' });
  await field.fill('#0B1A2E');
  await field.blur();
  await expect.poll(() => token(page, '--desk')).toBe('#0b1a2e');
  await expect(
    page.getByTestId('background-picker-dark-custom'),
  ).toHaveAttribute('aria-checked', 'true');

  // Light keeps its own: Cream's page.
  await page.getByTestId('theme-card-light').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => token(page, '--area')).toBe('#fbfbfc');
  await page.getByTestId('background-picker-light-cream').click();
  await expect.poll(() => token(page, '--area')).toBe('#fbf8f1');

  // A restart opens on both.
  await app.close();
  const again = await electron.launch({
    args: ['.vite/build/main.cjs'],
    env: { ...process.env, RELAY_DEMO_JIRA: '', RELAY_DEMO: folder, ...env },
  });
  try {
    const next = await mainWindow(again);
    next.setDefaultTimeout(10_000);
    await expect(next.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect.poll(() => token(next, '--area')).toBe('#fbf8f1');
    await openAppearance(next);
    await next.getByTestId('theme-card-dark').click();
    await expect.poll(() => token(next, '--desk')).toBe('#0b1a2e');
  } finally {
    await again.close();
  }
});
