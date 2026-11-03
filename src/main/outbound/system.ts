import {
  app,
  globalShortcut,
  nativeImage,
  Notification,
  shell,
  type NativeImage,
} from 'electron';
import appIcon from '../../../assets/icons/icon.png?inline';
import {
  createOutbound,
  DEMO_OUTBOUND,
  type Outbound,
  type OutboundSystem,
} from './outbound';

let icon: NativeImage | undefined;
/** assets/icons/icon.png, made once on first use. */
const notificationIcon = () =>
  (icon ??= nativeImage.createFromDataURL(appIcon));

/** Electron's side of `Outbound`: the only file that calls these. */
const electronSystem: OutboundSystem = {
  openExternal: (href) => shell.openExternal(href),
  openPath: (path) => shell.openPath(path),
  showItemInFolder: (path) => shell.showItemInFolder(path),
  appFor: (href) => app.getApplicationNameForProtocol(href),
  openAtLogin: () => app.getLoginItemSettings().openAtLogin,
  setOpenAtLogin: (openAtLogin) => app.setLoginItemSettings({ openAtLogin }),
  registerShortcut: (accelerator, run) =>
    globalShortcut.register(accelerator, run),
  unregisterShortcut: (accelerator) => globalShortcut.unregister(accelerator),
  unregisterShortcuts: () => globalShortcut.unregisterAll(),
  notify: ({ onClick, ...options }) => {
    if (!Notification.isSupported()) return;
    // The app's own black and white icon, built in, so no system's cached
    // icon shows instead (macOS always shows the app bundle's icon).
    const notification = new Notification({
      ...options,
      ...(process.platform === 'darwin' ? {} : { icon: notificationIcon() }),
    });
    notification.on('click', onClick);
    notification.show();
  },
  relaunch: () => app.relaunch(),
};

/**
 * The app's `Outbound`; in demo mode the records, and the app's own
 * `globalThis[DEMO_OUTBOUND]` for tests to read.
 */
export function systemOutbound(demo: boolean): Outbound {
  const outbound = createOutbound(electronSystem, demo);
  if (demo) Object.assign(globalThis, { [DEMO_OUTBOUND]: outbound });
  return outbound;
}
