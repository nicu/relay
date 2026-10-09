import { app, BrowserWindow, type Rectangle } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { buildAppMenu } from './main/app-menu';
import {
  resolveWindowFrame,
  windowFrameOptions,
  type FramePreview,
} from './main/window-frame';
import { forwardWindowState, registerWindowIpc } from './main/window-ipc';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Set before the menu is built: "About / Hide / Quit JiraAssistant" read it.
app.setName('JiraAssistant');

let frame = resolveWindowFrame();

// Packaged builds get their icon from the bundle (forge.config.mts); in dev the
// Electron binary's own icon would show, so point it at ours.
const devIcon = app.isPackaged
  ? undefined
  : path.join(app.getAppPath(), 'assets/icons/icon.png');

const createWindow = (bounds?: Rectangle) => {
  const mainWindow = new BrowserWindow({
    title: 'JiraAssistant',
    width: 1360,
    height: 860,
    ...bounds,
    minWidth: 760,
    minHeight: 480,
    icon: devIcon,
    ...windowFrameOptions(frame),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  forwardWindowState(mainWindow);

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
};

function currentPreview(): FramePreview {
  return frame.captions === 'frame' ? 'linux-native' : frame.platform;
}

// Frame options are fixed at construction, so switching frames re-creates
// each window in place. Dev builds only.
function previewFrame(preview: FramePreview) {
  frame = resolveWindowFrame(preview);
  for (const old of BrowserWindow.getAllWindows()) {
    createWindow(old.getBounds());
    old.destroy();
  }
  buildMenu();
}

function buildMenu() {
  buildAppMenu({
    framePreview: app.isPackaged
      ? undefined
      : { current: currentPreview(), onSelect: previewFrame },
  });
}

app.whenReady().then(() => {
  // The macOS variant carries the Dock's standard padding; the plain icon would look oversized.
  if (devIcon) {
    app.dock?.setIcon(
      path.join(app.getAppPath(), 'assets/icons/icon-macos.png'),
    );
  }
  buildMenu();
  registerWindowIpc(() => frame);
  createWindow();

  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
