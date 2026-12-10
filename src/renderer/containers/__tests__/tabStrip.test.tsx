import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import {
  closeTabs,
  EMPTY_TABS,
  navigateTab,
  openTab,
  pageOf,
  setPinned,
  stepTab,
  type TabsState,
} from '../../../shared/tabs';
import { renderApp } from '../../../test/render';
import { useNavigation } from '../../hooks/useNavigation';
import { useTabCommands } from '../../hooks/useTabCommands';
import { runCommand, useCommandHandler } from '../../hooks/useCommands';
import { TitleBarContainer } from '../TitleBarContainer';

// Main's tabs, as data/tabs.ts runs them: the same transitions, the store
// set after each.
let state: TabsState;
let made = 0;
/** `late`: the store's change reaches the window after the command's answer, as IPC may deliver them. */
function fakeMain({ late = false } = {}) {
  const bridge = globalThis.fakeBridge;
  const publish = (next: TabsState) => {
    state = next;
    const send = () => bridge.setStore('tabs', { ...state, issues: {} });
    if (late) setTimeout(() => act(send), 10);
    else send();
  };
  // Each test starts with no tabs, whatever the last one left.
  state = EMPTY_TABS;
  bridge.setStore('tabs', { ...state, issues: {} });
  bridge.onCommand('tabs.open', ({ page }: { page: string }) => {
    const id = `t${++made}`;
    publish(openTab(state, { id, page }));
    return { id };
  });
  bridge.onCommand(
    'tabs.navigate',
    ({ id, page }: { id: string; page: string }) =>
      publish(navigateTab(state, id, page)),
  );
  bridge.onCommand('tabs.step', ({ id, by }: { id: string; by: 1 | -1 }) =>
    publish(stepTab(state, id, by)),
  );
  bridge.onCommand('tabs.close', ({ ids }: { ids: string[] }) =>
    publish(closeTabs(state, ids)),
  );
  bridge.onCommand('tabs.setPinned', (p: { id: string; pinned: boolean }) =>
    publish(setPinned(state, p.id, p.pinned)),
  );
  return bridge;
}

let navigation: ReturnType<typeof useNavigation>;
function Window() {
  navigation = useNavigation({ page: 'inbox', home: 'inbox' });
  useTabCommands({ navigation });
  useCommandHandler('nav.back', navigation.back);
  useCommandHandler('nav.forward', navigation.forward);
  useCommandHandler('tabs.new', navigation.newTab);
  return (
    <>
      <TitleBarContainer sidebarMode="full" navigation={navigation} />
      <output data-testid="shown">{navigation.activeId}</output>
    </>
  );
}

const shown = () => screen.getByTestId('shown').textContent;
const stripTabs = () =>
  screen
    .queryAllByTestId('strip-tab')
    .map((tab) => tab.getAttribute('aria-label'));

beforeEach(() => {
  made = 0;
});

it('starts on a tab of its own, and browses it with back and forward', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox']));

  act(() => navigation.go('my-work'));
  await waitFor(() => expect(shown()).toBe('my-work'));
  expect(stripTabs()).toEqual(['My work']);

  fireEvent.click(screen.getByTestId('history-nav-back'));
  await waitFor(() => expect(shown()).toBe('inbox'));
  fireEvent.click(screen.getByTestId('history-nav-forward'));
  await waitFor(() => expect(shown()).toBe('my-work'));
});

it('keeps each tab’s history its own', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  act(() => navigation.go('timesheet'));
  await waitFor(() => expect(shown()).toBe('timesheet'));

  // + : a new tab on the Open to page, shown.
  fireEvent.click(screen.getByTestId('tab-strip-new'));
  await waitFor(() => expect(stripTabs()).toEqual(['Timesheet', 'Inbox']));
  expect(shown()).toBe('inbox');
  expect(screen.getByTestId('history-nav-back')).toBeDisabled();

  // Back on the first tab: its back goes where it was.
  fireEvent.mouseDown(screen.getAllByTestId('strip-tab')[0]);
  await waitFor(() => expect(shown()).toBe('timesheet'));
  fireEvent.click(screen.getByTestId('history-nav-back'));
  await waitFor(() => expect(shown()).toBe('inbox'));
  expect(state.tabs.map(pageOf)).toEqual(['inbox', 'inbox']);
});

it('shows the tab beside one that closes, and a pinned one first, icon only', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  await act(() => navigation.openTab('activity'));
  await act(() => navigation.openTab('rules'));
  await waitFor(() => expect(stripTabs()).toHaveLength(3));

  // Pin Rules: it leads the strip, labelled as pinned.
  act(() => {
    globalThis.fakeBridge.setStore('tabs', {
      ...(state = setPinned(state, 't3', true)),
      issues: {},
    });
  });
  await waitFor(() =>
    expect(stripTabs()).toEqual([
      'Settings › Rules (pinned)',
      'Inbox',
      'Settings › Activity',
    ]),
  );

  // Close the shown one (Rules) from its menu's command: the next shows.
  fireEvent.mouseDown(screen.getAllByTestId('strip-tab')[1]);
  await waitFor(() => expect(shown()).toBe('inbox'));
  fireEvent.click(
    screen.getAllByTestId('strip-tab')[1].querySelector('button')!,
  );
  await waitFor(() =>
    expect(stripTabs()).toEqual([
      'Settings › Rules (pinned)',
      'Settings › Activity',
    ]),
  );
  expect(shown()).toBe('activity');
});

it('keeps the last tab: closing it leaves it where it was', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  act(() => navigation.go('timesheet'));
  await waitFor(() => expect(shown()).toBe('timesheet'));
  await act(() => runCommand('tabs.close', { ids: [state.tabs[0].id] }));
  expect(stripTabs()).toHaveLength(1);
  expect(shown()).toBe('timesheet');
});

it('opens a tab when none is left (Clear data)', async () => {
  const bridge = fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  act(() => navigation.go('timesheet'));
  await waitFor(() => expect(shown()).toBe('timesheet'));
  state = EMPTY_TABS;
  act(() => bridge.setStore('tabs', { ...state, issues: {} }));
  // A fresh one on the Open to page.
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox']));
  expect(shown()).toBe('inbox');
});

it('opens one tab at a time when the store arrives after the answer', async () => {
  fakeMain({ late: true });
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox']));
  fireEvent.click(screen.getByTestId('tab-strip-new'));
  await waitFor(() => expect(stripTabs()).toHaveLength(2));
  // Settled: no tab made for a tab the store hadn't brought yet.
  await new Promise((done) => setTimeout(done, 100));
  expect(stripTabs()).toEqual(['Inbox', 'Inbox']);
  expect(state.tabs).toHaveLength(2);
});

it('a page picked while a new tab is being made shows in the new tab, not the one left', async () => {
  const bridge = fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox']));
  act(() => navigation.go('timesheet'));
  await waitFor(() => expect(stripTabs()).toEqual(['Timesheet']));

  // Main takes a moment to make the tab (⌘T, then ⌘2 at once).
  bridge.onCommand('tabs.open', ({ page }: { page: string }) => {
    const id = `t${++made}`;
    return new Promise((done) =>
      setTimeout(() => {
        act(() => bridge.setStore('tabs', { ...state, issues: {} }));
        state = openTab(state, { id, page });
        act(() => bridge.setStore('tabs', { ...state, issues: {} }));
        done({ id });
      }, 20),
    );
  });
  act(() => navigation.newTab());
  act(() => navigation.go('my-work'));

  await waitFor(() => expect(stripTabs()).toEqual(['Timesheet', 'My work']));
  expect(shown()).toBe('my-work');
});

it('a page picked as the new tab arrives, before the window draws it, shows in the new tab', async () => {
  const bridge = fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox']));
  act(() => navigation.go('timesheet'));
  await waitFor(() => expect(stripTabs()).toEqual(['Timesheet']));

  let answered!: () => void;
  const answer = new Promise<void>((done) => (answered = done));
  bridge.onCommand('tabs.open', ({ page }: { page: string }) => {
    const id = `t${++made}`;
    state = openTab(state, { id, page });
    act(() => bridge.setStore('tabs', { ...state, issues: {} }));
    setTimeout(answered);
    return { id };
  });
  // The key's handler is the last render's: its tab is still Timesheet.
  const go = navigation.go;
  act(() => navigation.newTab());
  await answer;
  act(() => go('my-work'));

  await waitFor(() => expect(stripTabs()).toEqual(['Timesheet', 'My work']));
  expect(shown()).toBe('my-work');
});

it('pins one tab, then another', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  await act(() => navigation.openTab('activity'));
  await waitFor(() => expect(shown()).toBe('activity'));
  act(() => void runCommand('tabs.togglePin', undefined));
  await waitFor(() =>
    expect(stripTabs()).toEqual(['Settings › Activity (pinned)', 'Inbox']),
  );
  fireEvent.mouseDown(screen.getAllByTestId('strip-tab')[1]);
  await waitFor(() => expect(shown()).toBe('inbox'));
  act(() => void runCommand('tabs.togglePin', undefined));
  await waitFor(() =>
    expect(stripTabs()).toEqual([
      'Settings › Activity (pinned)',
      'Inbox (pinned)',
    ]),
  );
});

it('keeps a pinned tab on its page: browsing from it shows another tab', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  await waitFor(() =>
    expect(screen.getByTestId('strip-tab')).toHaveAttribute(
      'aria-selected',
      'true',
    ),
  );
  act(() => void runCommand('tabs.togglePin', undefined));
  await waitFor(() => expect(stripTabs()).toEqual(['Inbox (pinned)']));
  act(() => navigation.go('my-work'));
  await waitFor(() =>
    expect(stripTabs()).toEqual(['Inbox (pinned)', 'My work']),
  );
  expect(shown()).toBe('my-work');
  // Back on the pinned tab, the same page again: the tab showing it.
  fireEvent.mouseDown(screen.getAllByTestId('strip-tab')[0]);
  await waitFor(() => expect(shown()).toBe('inbox'));
  act(() => navigation.go('my-work'));
  await waitFor(() => expect(shown()).toBe('my-work'));
  expect(stripTabs()).toHaveLength(2);
});

it('shows the strip with one tab, which has no × to close it', async () => {
  fakeMain();
  renderApp(<Window />);
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  expect(screen.queryByTestId('strip-tab-close')).toBeNull();
  await act(() => runCommand('tabs.new', undefined));
  await waitFor(() => expect(stripTabs()).toHaveLength(2));
  expect(screen.getAllByTestId('strip-tab-close')).toHaveLength(2);
  await act(() => runCommand('tabs.close', { ids: [state.tabs[1].id] }));
  await waitFor(() => expect(stripTabs()).toHaveLength(1));
  expect(screen.queryByTestId('strip-tab-close')).toBeNull();
});
