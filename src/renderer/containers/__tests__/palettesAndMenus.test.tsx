import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MockIssueSearchResult } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { requestMenu } from '../../hooks/menuHost';
import type { MenuEntry } from '../../hooks/useContextMenu';
import { CommandPaletteContainer } from '../CommandPaletteContainer';
import { MenuHostContainer } from '../MenuHostContainer';
import { QuickOpenContainer } from '../QuickOpenContainer';
import { ShortcutsEditorContainer } from '../ShortcutsEditorContainer';

// jsdom has no popover API, and focus doesn't reach a float's content, so
// keys are fired at the field or list that has them in the app.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => undefined;
  HTMLElement.prototype.hidePopover = () => undefined;
});

const type = (input: Element, value: string) =>
  fireEvent.change(input, { target: { value } });

// What a search found has its match marked, so its text comes in pieces.
const shows = (text: string) =>
  waitFor(() => expect(document.body.textContent).toContain(text));

const item = (label: string, overrides: Partial<MenuEntry> = {}): MenuEntry =>
  ({ label, run: () => undefined, ...overrides }) as MenuEntry;

describe('⌘K', () => {
  const open = async (bridge: ReturnType<typeof renderApp>['bridge']) => {
    act(() => bridge.dispatch('view.focusSearch'));
    return await screen.findByTestId('command-palette-input');
  };

  it('runs the command picked, as it closes', async () => {
    const { bridge } = renderApp(<CommandPaletteContainer />);
    bridge.answer('searchIssues', { items: [], more: false });
    const input = await open(bridge);
    type(input, '> mark all as read');
    await screen.findByText('Mark All as Read', { exact: false });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(screen.queryByTestId('command-palette')).not.toBeInTheDocument(),
    );
    expect(bridge.calls.map((call) => call.name)).toContain(
      'inbox.markAllRead',
    );
  });

  it('lights a row under the pointer where it is; the keys bring theirs into view', async () => {
    const { bridge } = renderApp(<CommandPaletteContainer />);
    bridge.answer('searchIssues', { items: [], more: false });
    const input = await open(bridge);
    type(input, '> ');
    await waitFor(() =>
      expect(screen.getAllByTestId('palette-item').length).toBeGreaterThan(2),
    );
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    scrolled.mockClear();
    const rows = screen.getAllByTestId('palette-item');
    expect(rows.length).toBeGreaterThan(1);
    fireEvent.mouseMove(rows[1]);
    await waitFor(() =>
      expect(rows[1]).toHaveAttribute('aria-selected', 'true'),
    );
    expect(scrolled).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(scrolled).toHaveBeenCalled());
    scrolled.mockRestore();
  });

  it('lists the issues a query finds', async () => {
    const { bridge } = renderApp(<CommandPaletteContainer />);
    bridge.answer('searchIssues', {
      items: [MockIssueSearchResult({ key: 'APP-7', summary: 'Login fails' })],
      more: false,
    });
    type(await open(bridge), 'login');
    await shows('Login fails');
  });
});

describe('one finder: ⌘K, and ⌘P on issues', () => {
  it('hands what was typed across, and ⌫ in ⌘P’s empty field goes back to ⌘K', async () => {
    const { bridge } = renderApp(
      <>
        <CommandPaletteContainer />
        <QuickOpenContainer />
      </>,
    );
    bridge.answer('searchIssues', { items: [], more: false });
    act(() => bridge.dispatch('view.focusSearch'));
    type(await screen.findByTestId('command-palette-input'), 'login');

    act(() => bridge.dispatch('view.quickOpen'));
    const issues = await screen.findByTestId('quick-open-input');
    expect((issues as HTMLInputElement).value).toBe('login');
    expect(screen.getByTestId('quick-open-chip')).toHaveTextContent('Issues');
    expect(screen.queryByTestId('command-palette-input')).toBeNull();

    type(issues, '');
    fireEvent.keyDown(issues, { key: 'Backspace' });
    await screen.findByTestId('command-palette-input');
    expect(screen.queryByTestId('quick-open-input')).toBeNull();
  });
});

describe('⌘P', () => {
  const open = async (bridge: ReturnType<typeof renderApp>['bridge']) => {
    act(() => bridge.dispatch('view.quickOpen'));
    return await screen.findByTestId('quick-open-input');
  };

  it('toggles a pill from the keyboard, and takes it off with ⌫', async () => {
    const { bridge } = renderApp(<QuickOpenContainer />);
    bridge.answer('searchIssues', { items: [], more: false });
    const input = await open(bridge);
    const pressed = () =>
      screen
        .getAllByTestId('search-pill')
        .find((chip) => chip.dataset.pillId === 'scope:comment')
        ?.getAttribute('aria-pressed');
    const before = pressed();
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(pressed()).not.toBe(before));
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.keyDown(input, { key: 'Backspace' });
    await waitFor(() => expect(pressed()).toBe(before));
  });

  it('opens the row picked in Jira with the browser key', async () => {
    const { bridge } = renderApp(<QuickOpenContainer />);
    bridge.answer('searchIssues', {
      items: [MockIssueSearchResult({ key: 'APP-7', summary: 'Login fails' })],
      more: false,
    });
    const input = await open(bridge);
    type(input, 'login');
    await shows('Login fails');
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    await waitFor(() =>
      expect(screen.queryByTestId('quick-open')).not.toBeInTheDocument(),
    );
    expect(bridge.calls).toContainEqual({
      kind: 'command',
      name: 'issues.openInBrowser',
      params: { key: 'APP-7' },
    });
  });
});

describe('a menu', () => {
  const show = (entries: MenuEntry[]) => {
    let closed: Promise<void> | undefined;
    act(() => {
      closed = requestMenu(entries, { x: 0, y: 0 });
    });
    return closed as Promise<void>;
  };
  // The level's keys land on its field once it has one, else its list.
  const key = (name: string) => {
    const target =
      document.querySelector('[role="combobox"]') ??
      document.querySelector('[role="listbox"]');
    fireEvent.keyDown(target as Element, { key: name });
  };

  it('runs the entry the keys land on, after closing', async () => {
    renderApp(<MenuHostContainer />);
    let ran = '';
    const closed = show([
      item('First', { run: () => (ran = 'first') }),
      item('Second', { run: () => (ran = 'second') }),
    ]);
    await screen.findByText('Second');
    key('ArrowDown');
    key('ArrowDown');
    key('Enter');
    await closed;
    expect(ran).toBe('second');
  });

  it('finds a submenu’s rows by typing', async () => {
    renderApp(<MenuHostContainer />);
    let ran = false;
    const closed = show([
      item('Move', {
        submenu: () => [item('To Do', { run: () => (ran = true) })],
      }),
    ]);
    await screen.findByText('Move');
    key('t');
    await shows('To Do');
    key('Enter');
    await closed;
    expect(ran).toBe(true);
  });

  it('keeps a submenu by its row as its menu scrolls, and closes it once the row is partly hidden', async () => {
    renderApp(<MenuHostContainer />);
    const closed = show([
      item('Move', { submenu: () => [item('To Do')] }),
      item('Other'),
    ]);
    await screen.findByText('Move');
    key('ArrowDown');
    key('ArrowRight');
    await shows('To Do');
    // The first level's rows (the popover's top layer hides them from roles).
    const list = document.querySelector('[role="listbox"]')!;
    const row = screen.getByText('Move').closest('[role="option"]')!;
    const at = (element: Element, top: number, bottom: number) =>
      Object.defineProperty(element, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({
          top,
          bottom,
          left: 0,
          right: 100,
          width: 100,
          height: bottom - top,
        }),
      });
    at(list, 0, 200);

    // Still in view: it stays.
    at(row, 40, 70);
    fireEvent.scroll(list);
    expect(screen.getByText('To Do')).toBeInTheDocument();

    // Partly above the rows' top: it closes, the menu stays.
    at(row, -10, 20);
    fireEvent.scroll(list);
    await waitFor(() =>
      expect(screen.queryByText('To Do')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Move')).toBeInTheDocument();
    key('Escape');
    await closed;
  });

  it('clears a search on Esc before closing', async () => {
    renderApp(<MenuHostContainer />);
    const closed = show([item('Alpha'), item('Beta')]);
    await screen.findByText('Alpha');
    key('z');
    await screen.findByText('Nothing matches “z”');
    key('Escape');
    await screen.findByText('Alpha');
    key('Escape');
    await closed;
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
  });
});

describe('the shortcuts editor', () => {
  const row = (id: string) =>
    screen
      .getAllByTestId('shortcut-row')
      .find((element) => element.dataset.commandId === id) as HTMLElement;

  it('saves new keys through settings.set', async () => {
    const { bridge, user } = renderApp(<ShortcutsEditorContainer />);
    await user.click(
      within(row('view.focusSearch')).getByTestId('shortcut-row-keys'),
    );
    await user.keyboard('{Control>}{Shift>}y{/Shift}{/Control}');
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'settings.set',
        params: {
          key: 'shortcuts',
          value: { 'view.focusSearch': 'Mod+Shift+Y' },
        },
      }),
    );
  });

  it('asks before taking keys from another command, then replaces', async () => {
    const { bridge, user } = renderApp(<ShortcutsEditorContainer />);
    await user.click(
      within(row('view.toggleSidebar')).getByTestId('shortcut-row-keys'),
    );
    await user.keyboard('{Control>}k{/Control}');
    const replace = await within(row('view.toggleSidebar')).findByTestId(
      'shortcut-row-replace',
    );
    expect(bridge.calls).toEqual([]);
    await user.click(replace);
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'settings.set',
        params: {
          key: 'shortcuts',
          value: { 'view.focusSearch': null, 'view.toggleSidebar': 'Mod+K' },
        },
      }),
    );
  });

  it('says so when a search finds nothing', async () => {
    const { user } = renderApp(<ShortcutsEditorContainer />);
    await user.type(
      screen.getByRole('textbox', { name: 'Search shortcuts' }),
      'zzzqq',
    );
    expect(
      await screen.findByText('No shortcuts match “zzzqq”'),
    ).toBeInTheDocument();
  });
});
