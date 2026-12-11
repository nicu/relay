import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import { CALENDAR_LAYOUT_SHOWN } from '../shared/issue-calendar';
import { isRunning } from '../shared/timers';
import { assistantOn as assistantShown } from '../shared/assistant';
import { commandOn, MODULES_ALL } from '../shared/modules';
import {
  COMMANDS,
  needsAssistant,
  type CommandId,
  type CommandParams,
  type PlainCommandId,
} from '../shared/commands';
import {
  effectiveKeymap,
  isEditingBinding,
  isWindowWide,
  type Keymap,
  type ShortcutOverrides,
  toAccelerator,
} from '../shared/keymap';
import { midSentence } from '../shared/format';
import {
  platformOf,
  fileManagerName,
  type ThemePreference,
} from '../shared/window-frame';
import { runInMainWindow } from './windows/open-main';
import type { AppContext } from './core/context';
import type { FramePreview } from './windows/frame';

const FRAME_PREVIEWS: { id: FramePreview; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows 11' },
  { id: 'linux', label: 'Linux · GNOME' },
  { id: 'linux-native', label: 'Linux · native frame (KDE)' },
];

/** ⌘K's Theme › rows, the same words in View › Theme. */
const THEMES = (COMMANDS['app.setTheme'].palette?.entries ?? []).map(
  ({ title, params }) => ({
    theme: params.theme as ThemePreference,
    label: title.split(' › ')[1] ?? title,
  }),
);

/**
 * The application menu, built entirely from the command catalog: every item
 * runs a command by id. Rebuilt when the stores it reflects change.
 */
export function installAppMenu(
  context: AppContext,
  options: { develop: boolean },
) {
  const { commands, stores, windows } = context;

  // The user's shortcut overrides (Settings › Keyboard). Guarded
  // so the menu still builds if the preferences store isn't defined yet.
  const overrides = (): ShortcutOverrides | undefined => {
    try {
      return stores.get('app.preferences').shortcuts;
    } catch {
      return undefined;
    }
  };
  // Set by each build, read by `item`.
  let keymap: Keymap = effectiveKeymap();
  const assistantOn = () => {
    try {
      return assistantShown(stores.get('app.preferences'));
    } catch {
      return false;
    }
  };
  // The modules on (Settings › Features); all before an account opens.
  const modules = () => {
    try {
      return stores.get('app.preferences').modules;
    } catch {
      return MODULES_ALL;
    }
  };

  // Shortcuts are handled in the renderer (so they also work where the menu
  // lives behind ≡); the menu only shows them. macOS ignores
  // `registerAccelerator: false`: a key shown there is live, even while
  // typing. So it shows only ⌘ combos a text field doesn't use; ⌥D (the
  // Timesheet's Day) or ⌥← would fire from any field.
  const shownKey = (binding: string | undefined) =>
    binding &&
    (process.platform !== 'darwin' ||
      (isWindowWide(binding) && !isEditingBinding(binding)))
      ? toAccelerator(binding)
      : undefined;
  /** Running timers, read while an account is open (its store). */
  const runningTimers = () => {
    try {
      return stores.get('timers').entries.filter(isRunning);
    } catch {
      return [];
    }
  };
  const timersMenu = (): MenuItemConstructorOptions[] => {
    const running = runningTimers();
    if (running.length === 0)
      return [{ label: 'No timer running', enabled: false }];
    return [
      ...running.map((entry) =>
        item(
          'timers.stop',
          { key: entry.issueKey },
          {
            label: `Stop timer on ${entry.issueKey}`,
            sublabel: entry.summary,
          },
        ),
      ),
      { type: 'separator' as const },
      item('timers.stopAll', undefined),
      item('timers.show', undefined),
    ];
  };

  /** Window commands that show something of the main window's. */
  const inMainWindow = (id: CommandId) =>
    COMMANDS[id].host === 'window' &&
    (id === 'settings.open' || id.startsWith('nav.'));

  const item = <K extends CommandId>(
    id: K,
    params: CommandParams<K>,
    extra: MenuItemConstructorOptions = {},
  ): MenuItemConstructorOptions => {
    const binding = keymap[id];
    return {
      label: COMMANDS[id].title,
      accelerator: shownKey(binding),
      registerAccelerator: false,
      // Only its module's on, and the Assistant's once a model is set up.
      visible:
        commandOn(modules(), id, params) &&
        (!needsAssistant(id) || assistantOn()),
      click: (_menuItem, win) => {
        // Settings… and Go's pages are the main window's, open or not.
        if (inMainWindow(id)) void runInMainWindow(context, id, params);
        else
          void commands.run(
            id,
            params,
            win instanceof BrowserWindow ? win : null,
          );
      },
      ...extra,
    };
  };

  // Open in browser, Copy link and Link to issue on the issue the window
  // shows, with their keys' accelerators.
  const shown = (
    id: 'issues.openInBrowser' | 'issues.copyLink' | 'issues.addRelation',
  ) => {
    const binding = keymap[id];
    return item(
      'issues.runOnSelected',
      { id },
      {
        label: COMMANDS[id].title,
        accelerator: shownKey(binding),
      },
    );
  };
  const inbox = (id: PlainCommandId) =>
    item(id, undefined, {
      enabled: stores.get('app.page') === 'inbox',
    });

  const build = () => {
    const isMac = process.platform === 'darwin';
    keymap = effectiveKeymap(overrides());
    const connected = stores.get('jira.connection').status === 'connected';
    const theme = stores.get('app.theme');
    const undo = stores.get('app.undo');
    // Check for Updates…, or what to do about the update found.
    const update = stores.get('app.update');
    const updateItem =
      update.state === 'ready'
        ? item('updates.install', undefined, {
            label:
              update.method === 'install'
                ? `Restart to update to Relay ${update.latest?.version}`
                : `Show Relay ${update.latest?.version} in ${fileManagerName(platformOf(process.platform))}`,
          })
        : update.state === 'available'
          ? item('updates.download', undefined, {
              label: `Download Relay ${update.latest?.version}…`,
            })
          : item('updates.check', undefined, {
              enabled:
                update.state !== 'checking' && update.state !== 'downloading',
            });

    const template: MenuItemConstructorOptions[] = [
      // macOS: the app menu, with Settings… where macOS puts it.
      ...(isMac
        ? [
            {
              role: 'appMenu',
              submenu: [
                { role: 'about' },
                updateItem,
                { type: 'separator' },
                item('settings.open', undefined),
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' },
              ],
            } as MenuItemConstructorOptions,
          ]
        : []),
      {
        label: 'File',
        submenu: [
          connected
            ? item('jira.disconnect', undefined)
            : item('app.openSetupWindow', undefined),
          { type: 'separator' },
          item('tabs.new', undefined),
          item('tabs.reopen', undefined),
          item('tabs.close', undefined),
          // A command, so its key is the keymap's (⇧⌘W) and can be changed.
          item('window.close', undefined),
          ...(isMac
            ? []
            : ([
                { type: 'separator' },
                { role: 'quit' },
              ] as MenuItemConstructorOptions[])),
        ],
      },
      {
        label: 'Edit',
        // Undo / Redo are app commands; in a text field they edit the text.
        submenu: [
          item('app.undo', undefined, {
            label: undo.undoLabel
              ? `Undo ${midSentence(undo.undoLabel)}`
              : 'Undo',
            enabled: undo.canUndo,
          }),
          item('app.redo', undefined, {
            label: undo.redoLabel
              ? `Redo ${midSentence(undo.redoLabel)}`
              : 'Redo',
            enabled: undo.canRedo,
          }),
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          ...(isMac
            ? ([
                { role: 'pasteAndMatchStyle' },
                { role: 'delete' },
              ] as MenuItemConstructorOptions[])
            : [{ role: 'delete' } as MenuItemConstructorOptions]),
          { role: 'selectAll' },
          { type: 'separator' },
          // Find in the page (the window's find bar), where macOS keeps it.
          {
            label: 'Find',
            submenu: [
              item('page.find', undefined),
              item('page.findNext', undefined),
              item('page.findPrevious', undefined),
            ],
          },
          // Windows and Linux: Settings… ends the Edit menu (GNOME's
          // Preferences spot); on macOS it lives in the app menu.
          ...(isMac
            ? []
            : ([
                { type: 'separator' },
                item('settings.open', undefined),
              ] as MenuItemConstructorOptions[])),
        ],
      },
      {
        label: 'View',
        submenu: [
          item('view.toggleSidebar', undefined),
          item('view.toggleSidebarClosed', undefined),
          item('view.toggleSidePanel', undefined),
          item('assistant.open', undefined),
          item('view.focusSearch', undefined),
          { type: 'separator' },
          item('issues.showList', undefined),
          item('issues.showBoard', undefined),
          item('issues.showTimeline', undefined),
          ...(CALENDAR_LAYOUT_SHOWN
            ? [item('issues.showCalendar', undefined)]
            : []),
          { type: 'separator' },
          item('view.displayOptions', undefined),
          item('issues.toggleSortDirection', undefined),
          { type: 'separator' },
          item('view.refresh', undefined, { enabled: connected }),
          item('sync.refreshAll', undefined, { enabled: connected }),
          { type: 'separator' },
          // A group is a submenu named for it, its rows the catalog's titles
          // (⌘K says "Timesheet › Day" for the same row).
          {
            label: COMMANDS['nav.timesheet'].title,
            submenu: [
              item('timesheet.showDay', undefined),
              item('timesheet.showWeek', undefined),
              item('timesheet.showMonth', undefined),
              { type: 'separator' },
              item('timesheet.today', undefined),
              item('timesheet.previous', undefined),
              item('timesheet.next', undefined),
              { type: 'separator' },
              item('timesheet.generate', undefined),
              item('timesheet.acceptAllDrafts', undefined, {
                // Handled by the Timesheet, while it shows.
                enabled: stores.get('app.page') === 'timesheet',
              }),
              { type: 'separator' },
              item('timesheet.discardAllDrafts', undefined, {
                // Handled by the Timesheet, while it shows.
                enabled: stores.get('app.page') === 'timesheet',
              }),
            ],
          },
          { type: 'separator' },
          {
            label: 'Theme',
            submenu: THEMES.map(({ theme: value, label }) =>
              item(
                'app.setTheme',
                { theme: value },
                {
                  label,
                  type: 'radio',
                  checked: value === theme,
                },
              ),
            ),
          },
          { type: 'separator' },
          // ⌘R is the page's Refresh (view.refresh).
          { role: 'reload', accelerator: 'Shift+CmdOrCtrl+R' },
          // Packaged builds offer no devtools (windows/manager.ts closes them).
          ...(options.develop ? [{ role: 'toggleDevTools' as const }] : []),
          { type: 'separator' },
          { role: 'togglefullscreen' },
          { type: 'separator' },
          // The window's zoom is Chromium's own, with its keys on every OS
          // (⌘/Ctrl +, −, 0): roles, not commands, so nothing overrides them.
          // zoomIn's own accelerator is CmdOrCtrl+Plus, which Windows and
          // Linux only match with Shift held, so it's bound to = (the + key
          // unshifted), and a hidden twin keeps Plus (⇧= and the keypad's +).
          { role: 'resetZoom' },
          { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
          {
            role: 'zoomIn',
            accelerator: 'CmdOrCtrl+Plus',
            visible: false,
            acceleratorWorksWhenHidden: true,
          },
          { role: 'zoomOut' },
          { type: 'separator' },
          {
            label: 'Timeline',
            submenu: [
              item('timeline.zoomIn', undefined),
              item('timeline.zoomOut', undefined),
              item('timeline.zoomFit', undefined),
              { type: 'separator' },
              item('timeline.today', undefined),
            ],
          },
        ],
      },
      {
        label: 'Go',
        submenu: [
          // The sidebar's order, then the pages reached elsewhere.
          item('nav.inbox', undefined),
          item('nav.myWork', undefined),
          item('nav.triage', undefined),
          item('nav.timesheet', undefined),
          item('nav.releases', undefined),
          item('nav.assistant', undefined),
          { type: 'separator' },
          item('nav.activity', undefined),
          item('nav.rules', undefined),
          item('nav.skills', undefined),
          item('nav.playbooks', undefined),
          item('nav.errors', undefined),
          item('nav.captures', undefined),
          { type: 'separator' },
          item('view.quickOpen', undefined),
          { type: 'separator' },
          item('nav.back', undefined),
          item('nav.forward', undefined),
          item('nav.recent', undefined),
          { type: 'separator' },
          item('tabs.next', undefined),
          item('tabs.previous', undefined),
        ],
      },
      {
        // The issue the window shows: its page, or the open panel's.
        label: 'Issue',
        submenu: [
          item('issues.create', undefined),
          { type: 'separator' },
          // Grouped as the issue's own menu: Open | Copy | Pin | what's
          // added to it | how its thread shows.
          item('issues.openInTab', undefined),
          shown('issues.openInBrowser'),
          { type: 'separator' },
          shown('issues.copyLink'),
          { type: 'separator' },
          item('tabs.togglePin', undefined),
          { type: 'separator' },
          item('worklogs.log', undefined),
          shown('issues.addRelation'),
          { type: 'separator' },
          item('issues.toggleThreadOrder', undefined),
          item('issues.toggleOwnWorklogs', undefined, {
            type: 'checkbox',
            checked: stores.get('app.preferences').worklogsMineOnly,
          }),
        ],
      },
      {
        // The running timers (docs/plans/playbooks.md › Timers), each to
        // stop, for when the sidebar is closed.
        label: 'Timers',
        submenu: timersMenu(),
      },
      {
        // The open item, or the ticked ones; only while Inbox shows.
        label: 'Inbox',
        submenu: [
          // Grouped as Inbox's own menus: Read, Snooze | Done, Not mine |
          // every item | what's shown.
          inbox('inbox.toggleReadSelected'),
          inbox('inbox.snoozeSelected'),
          { type: 'separator' },
          inbox('inbox.doneSelected'),
          inbox('inbox.dismissSelected'),
          { type: 'separator' },
          inbox('inbox.markAllRead'),
          inbox('inbox.clearRead'),
          { type: 'separator' },
          inbox('inbox.toggleSnoozed'),
        ],
      },
      ...(options.develop
        ? [
            {
              label: 'Develop',
              submenu: [
                {
                  label: 'Window frame',
                  submenu: FRAME_PREVIEWS.map(({ id, label }) => ({
                    label,
                    type: 'radio' as const,
                    checked: id === windows.framePreview,
                    click: () => {
                      windows.previewFrame(id);
                      build();
                    },
                  })),
                },
              ],
            },
          ]
        : []),
      { role: 'windowMenu' },
      {
        role: 'help',
        submenu: [
          // macOS has it in the app menu.
          ...(isMac ? [] : [updateItem, { type: 'separator' } as const]),
          item('updates.openReleaseNotes', undefined),
          item('app.reportIssue', undefined),
          item('nav.errors', undefined),
        ],
      },
    ];

    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  };

  let timersShown = '';
  build();
  // The update's state, not each percent of a download.
  let updateState = stores.get('app.update').state;
  stores.subscribe((id) => {
    if (id === 'app.update') {
      if (stores.get('app.update').state === updateState) return;
      updateState = stores.get('app.update').state;
      build();
      return;
    }
    // The running timers' list, as timers start and stop.
    if (id === 'timers') {
      const running = runningTimers()
        .map((entry) => entry.id)
        .join();
      if (running === timersShown) return;
      timersShown = running;
      build();
      return;
    }
    if (
      id === 'jira.connection' ||
      id === 'app.theme' ||
      id === 'app.undo' ||
      id === 'app.page' ||
      id === 'app.preferences'
    ) {
      build();
    }
  });
}
