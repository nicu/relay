// Menus you can type in (website/guide/menus.mdx): a row's menu, the same
// menu searched (a match inside a submenu shows where it lives), and a
// field's menu from the keyboard alone.

import { issueRow, press, ready, show } from '../helpers';
import { expect, test } from './shots';

test('a row menu, searched, and a field from the keyboard', async ({
  page,
  shot,
}) => {
  await ready(page);
  await show(page, 'myWork');

  // A row's menu: its fields as submenus first, then the rest.
  await issueRow(page, 'NW-118').click({ button: 'right' });
  const menu = page.getByTestId('menu-nw-118');
  await expect(menu).toBeVisible();
  await expect(page.getByTestId('menu-item-status')).toBeVisible();
  await shot('menus/row-menu');

  // Typing searches it and its submenus: Status › In Review.
  await page.keyboard.type('review');
  await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
  await shot('menus/row-menu-search');
  // Esc clears the search, then closes the menu.
  await press(page, 'Escape');
  await expect(page.getByTestId('menu-item-status')).toBeVisible();
  await press(page, 'Escape');
  await expect(menu).toHaveCount(0);

  // The keyboard alone: ⌥S, a few letters, ↵.
  await issueRow(page, 'NW-118').click();
  await press(page, 'Alt+S');
  await expect(page.getByTestId('menu-item-in-review')).toBeVisible();
  await page.keyboard.type('rev');
  await expect(page.getByTestId('menu-item-in-progress')).toHaveCount(0);
  await press(page, 'Enter');
  await expect(page.getByTestId('toast-message')).toHaveText(
    'Moved NW-118 to In Review',
  );
  await expect(page.getByTestId('toast-message')).toHaveCount(0, {
    timeout: 20_000,
  });

  // ⌥A: the people menu has its field from the start, and finds as you type.
  await press(page, 'Alt+A');
  const field = page.getByTestId('menu-assign-nw-118-to-search');
  await expect(field).toBeFocused();
  await page.keyboard.type('tom');
  await expect(page.getByTestId('menu-item-tom-becker')).toBeVisible();
  await expect(page.getByTestId('menu-item-sam-okafor')).toHaveCount(0);
  await shot('menus/assignee');
  await press(page, 'Escape');
  await press(page, 'Escape');
});
