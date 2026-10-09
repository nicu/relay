import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import { IPC, type AppCommand } from '../shared/window-frame';
import type { FramePreview } from './window-frame';

// Shortcuts are handled in the renderer so they also work on Windows/Linux,
// where the menu lives behind the ≡ button. The menu only shows the
// accelerator (registerAccelerator: false) and forwards clicks as commands.
function command(
  label: string,
  id: AppCommand,
  accelerator?: string,
): MenuItemConstructorOptions {
  return {
    label,
    accelerator,
    registerAccelerator: false,
    click: (_item, win) => {
      const target =
        win instanceof BrowserWindow ? win : BrowserWindow.getFocusedWindow();
      target?.webContents.send(IPC.command, id);
    },
  };
}

const FRAME_PREVIEWS: { id: FramePreview; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows 11' },
  { id: 'linux', label: 'Linux · GNOME' },
  { id: 'linux-native', label: 'Linux · Native Frame (KDE)' },
];

interface AppMenuOptions {
  /** Present only in dev builds: re-creates the window with another frame. */
  framePreview?: {
    current: FramePreview;
    onSelect: (preview: FramePreview) => void;
  };
}

function developMenu(
  framePreview: NonNullable<AppMenuOptions['framePreview']>,
): MenuItemConstructorOptions {
  return {
    label: 'Develop',
    submenu: [
      {
        label: 'Window Frame',
        submenu: FRAME_PREVIEWS.map(({ id, label }) => ({
          label,
          type: 'radio',
          checked: id === framePreview.current,
          click: () => framePreview.onSelect(id),
        })),
      },
    ],
  };
}

export function buildAppMenu({ framePreview }: AppMenuOptions = {}) {
  const isMac = process.platform === 'darwin';

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        command('Toggle Sidebar', 'toggle-sidebar', 'CmdOrCtrl+\\'),
        command('Toggle Right Panel', 'toggle-inspector', 'CmdOrCtrl+Alt+\\'),
        command('Search or Run Command', 'focus-search', 'CmdOrCtrl+K'),
        { type: 'separator' },
        command('Back', 'go-back', 'CmdOrCtrl+['),
        command('Forward', 'go-forward', 'CmdOrCtrl+]'),
        { type: 'separator' },
        {
          label: 'Theme',
          submenu: [
            command('Match System', 'theme:system'),
            command('Graphite', 'theme:graphite'),
            command('Paper', 'theme:paper'),
          ],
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
    ...(framePreview ? [developMenu(framePreview)] : []),
    { role: 'windowMenu' },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
