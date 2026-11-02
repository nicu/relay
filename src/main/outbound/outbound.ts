// Everything main hands the operating system or another app, in one place
// (docs/security.md): links and AI apps, files shown in the file manager,
// login items, system-wide shortcuts, desktop notifications, a relaunch. Demo mode
// (RELAY_DEMO) does none of it: each is recorded and answered as if it
// happened, so flows go on and tests and guides can see what would have.
// Electron-free; `system.ts` gives it Electron's side.

import type { SafeLink } from './links';

/** A desktop notification, and what clicking it does. */
export interface OutboundNotification {
  title: string;
  body: string;
  silent: boolean;
  /** A system sound by name (macOS). */
  sound?: string;
  onClick(): void;
}

/** What the system does for each: Electron's `shell`, `app`, `globalShortcut`, `Notification`. */
export interface OutboundSystem {
  openExternal(href: string): Promise<void>;
  /** '' when it opened, else the system's error. */
  openPath(path: string): Promise<string>;
  showItemInFolder(path: string): void;
  /** The app that takes a link's scheme, '' when none does. */
  appFor(href: string): string;
  openAtLogin(): boolean;
  setOpenAtLogin(open: boolean): void;
  /** False when another app holds it. */
  registerShortcut(accelerator: string, run: () => void): boolean;
  unregisterShortcut(accelerator: string): void;
  unregisterShortcuts(): void;
  notify(notification: OutboundNotification): void;
  /** Starts the app again once this one exits (an account switch, Remove all data). */
  relaunch(): void;
}

export type OutboundKind =
  | 'open'
  | 'openPath'
  | 'showItem'
  | 'openAtLogin'
  | 'shortcut'
  | 'notification'
  | 'relaunch';

/** One thing demo mode didn't hand the system: the link, path, shortcut, `on`/`off`, or title. */
export interface OutboundRecord {
  kind: OutboundKind;
  target: string;
}

export interface Outbound extends Omit<
  OutboundSystem,
  'openExternal' | 'appFor'
> {
  /** Opens a checked link (`checkLink`): nothing else opens. */
  open(link: SafeLink): Promise<void>;
  appFor(link: SafeLink): string;
  /** What demo mode kept from the system, oldest first; empty otherwise. */
  records(): readonly OutboundRecord[];
}

/** Where a demo app's records are, for `app.evaluate` in end-to-end tests. */
export const DEMO_OUTBOUND = '__relayOutbound';

/** The system's own, or, in demo mode, a record of each instead. */
export function createOutbound(
  system: OutboundSystem,
  demo: boolean,
): Outbound {
  if (!demo) {
    return {
      ...system,
      open: (link) => system.openExternal(link.href),
      appFor: (link) => system.appFor(link.href),
      records: () => [],
    };
  }
  const kept: OutboundRecord[] = [];
  const record = (kind: OutboundKind, target: string) =>
    void kept.push({ kind, target });
  let atLogin = false;
  return {
    open: async (link) => record('open', link.href),
    openPath: async (path) => {
      record('openPath', path);
      return '';
    },
    showItemInFolder: (path) => record('showItem', path),
    // Every link has an app here: it opens (is recorded) rather than copied.
    appFor: () => 'Demo',
    openAtLogin: () => atLogin,
    setOpenAtLogin: (open) => {
      atLogin = open;
      record('openAtLogin', open ? 'on' : 'off');
    },
    // Never held, so parallel demo apps don't fight over it.
    registerShortcut: (accelerator) => {
      record('shortcut', accelerator);
      return true;
    },
    unregisterShortcut: () => undefined,
    unregisterShortcuts: () => undefined,
    notify: ({ title }) => record('notification', title),
    // A second app would outlive the test that started this one.
    relaunch: () => record('relaunch', ''),
    records: () => kept,
  };
}
