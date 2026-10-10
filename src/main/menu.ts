import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import {
  COMMANDS,
  type CommandId,
  type CommandParams,
} from '../shared/commands';
import { KEYMAP, toAccelerator } from '../shared/keymap';
import type { ThemePreference } from '../shared/window-frame';
import type { AppContext } from './core/context';
import type { FramePreview } from './windows/frame';

const FRAME_PREVIEWS: { id: FramePreview; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows 11' },
  { id: 'linux', label: 'Linux · GNOME' },
  { id: 'linux-native', label: 'Linux · Native Frame (KDE)' },
];

const THEMES: { theme: ThemePreference; label: string }[] = [
  { theme: 'system', label: 'Match System' },
  { theme: 'graphite', label: 'Graphite' },
  { theme: 'paper', label: 'Paper' },
];

/**
 * The application menu, built entirely from the command catalog: every item
 * runs a command by id. Rebuilt when the stores it reflects change.
 */
export function installAppMenu(
  context: AppContext,
  options: { develop: boolean },
) {
  const { commands, stores, windows } = context;

  // Shortcuts are handled in the renderer (so they also work where the menu
  // lives behind ≡); the menu only shows them.
  const item = <K extends CommandId>(
    id: K,
    params: CommandParams<K>,
    extra: MenuItemConstructorOptions = {},
  ): MenuItemConstructorOptions => {
    const binding = KEYMAP[id];
    return {
      label: COMMANDS[id].title,
      accelerator: binding ? toAccelerator(binding) : undefined,
      registerAccelerator: false,
      click: (_menuItem, win) => {
        void commands.run(
          id,
          params,
          win instanceof BrowserWindow ? win : null,
        );
      },
      ...extra,
    };
  };

  const build = () => {
    const isMac = process.platform === 'darwin';
    const connected = stores.get('jira.connection').status === 'connected';
    const theme = stores.get('app.theme');
    const undo = stores.get('app.undo');

    const template: MenuItemConstructorOptions[] = [
      ...(isMac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
      {
        label: 'File',
        submenu: [
          connected
            ? item('jira.disconnect', undefined)
            : item('app.openSetupWindow', undefined),
          { type: 'separator' },
          isMac ? { role: 'close' } : { role: 'quit' },
        ],
      },
      {
        label: 'Edit',
        // Undo / Redo are app commands; in a text field they edit the text.
        submenu: [
          item('app.undo', undefined, {
            label: undo.undoLabel ? `Undo ${undo.undoLabel}` : 'Undo',
            enabled: undo.canUndo,
          }),
          item('app.redo', undefined, {
            label: undo.redoLabel ? `Redo ${undo.redoLabel}` : 'Redo',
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
        ],
      },
      {
        label: 'View',
        submenu: [
          item('view.toggleSidebar', undefined),
          item('view.toggleInspector', undefined),
          item('view.focusSearch', undefined),
          { type: 'separator' },
          item('nav.back', undefined),
          item('nav.forward', undefined),
          { type: 'separator' },
          item('issues.showList', undefined),
          item('issues.showBoard', undefined),
          item('issues.toggleDisplayOptions', undefined),
          { type: 'separator' },
          item('week.showDay', undefined, { label: 'Calendar: Day' }),
          item('week.showWeek', undefined, { label: 'Calendar: Week' }),
          item('week.showMonth', undefined, { label: 'Calendar: Month' }),
          item('week.today', undefined, { label: 'Calendar: Today' }),
          item('week.toggleDisplayOptions', undefined),
          item('issues.refresh', undefined, { enabled: connected }),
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
          { role: 'reload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      ...(options.develop
        ? [
            {
              label: 'Develop',
              submenu: [
                {
                  label: 'Window Frame',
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
    ];

    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  };

  build();
  stores.subscribe((id) => {
    if (id === 'jira.connection' || id === 'app.theme' || id === 'app.undo') {
      build();
    }
  });
}
