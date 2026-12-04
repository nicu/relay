import { sep } from 'node:path';
// Everything main hands the operating system or another app, in one place
// (docs/security.md): links and AI apps, files shown in the file manager,
// login items, system-wide shortcuts, desktop notifications, a relaunch or
// an update's install, a file downloaded at the user's request (a Built-in
// model, an update), files another app
// reads (the browser extension's native host). Demo mode
// (RELAY_DEMO) does none of it: each is recorded and answered as if it
// happened, so flows go on and tests and guides can see what would have.
// Electron-free; `system.ts` gives it Electron's side.

import type { SafeLink } from './links';

/** A desktop notification, and what clicking it does. */
export interface OutboundNotification {
  /** One showing per key: a new one replaces it. */
  key: string;
  title: string;
  body: string;
  silent: boolean;
  /** A system sound by name (macOS). */
  sound?: string;
  /** Stays until acted on (Windows, Linux; macOS: the Alerts style). */
  sticky?: boolean;
  /** Its buttons' labels (macOS: a signed app in the Alerts style; Windows). */
  actions?: string[];
  onClick(): void;
  /** A button, by its index in `actions`. */
  onAction?(index: number): void;
  /** The system didn't show it (macOS, Windows), in its words. */
  onFailed?(error: string): void;
}

/** Drawing the eye to Relay: a bounce or flash once, or until it's in front. */
export type AttentionLevel = 'once' | 'until-focused';

/** A response: its status and its body, chunk by chunk. */
export interface Fetched {
  status: number;
  body: AsyncIterable<Uint8Array>;
}

/** How a download is asked for: from which byte, which redirects, until when. */
export interface DownloadRequest {
  /** A Range request from this byte when it's past 0. */
  from: number;
  /** Asked before each redirect; no fails the request. */
  allowRedirect: (to: string) => boolean;
  signal: AbortSignal;
}

/** What the system does for each: Electron's `shell`, `app`, `globalShortcut`, `Notification`, `net`. */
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
  /** The dock's bounce (macOS) or the taskbar's flash (Windows, Linux). */
  attention(level: AttentionLevel): void;
  /** Inbox's count on the dock (macOS), taskbar (Windows) or launcher (Linux); 0 hides it. */
  setBadge(count: number): void;
  /** Starts the app again once this one exits (an account switch, Remove all data). */
  relaunch(): void;
  /** Quits and installs the update Squirrel downloaded (Windows), starting it after. */
  installUpdate(): void;
  /** A GET of a file the user asked for, through Chromium's network stack. */
  download(url: string, request: DownloadRequest): Promise<Fetched>;
  /**
   * Writes files another app or the user reads, each with its folders and
   * mode: the browser extension's native host (its manifests and launcher),
   * a plugin's files, and rules', skills' and playbooks' exports.
   */
  writeFiles(files: OutboundFile[]): Promise<void>;
  /**
   * Windows: sets registry keys' default values under HKEY_CURRENT_USER (the
   * browser extension's native host, one key per browser).
   */
  setRegistryValues(values: { key: string; value: string }[]): Promise<void>;
  /** Moves files to the system's Trash (captures deleted in the app). */
  trash(paths: string[]): Promise<void>;
}

/** A file for another app, with its mode. */
export interface OutboundFile {
  path: string;
  /** Text as UTF-8, or bytes (a PDF). */
  content: string | Uint8Array;
  mode: number;
}

export type OutboundKind =
  | 'open'
  | 'openPath'
  | 'showItem'
  | 'openAtLogin'
  | 'shortcut'
  | 'notification'
  | 'attention'
  | 'badge'
  | 'relaunch'
  | 'install'
  | 'download'
  | 'writeFile'
  | 'registry'
  | 'trash';

/** One thing demo mode didn't hand the system: the link, path, shortcut, `on`/`off`, or title. */
export interface OutboundRecord {
  kind: OutboundKind;
  target: string;
}

export interface Outbound extends Omit<
  OutboundSystem,
  'openExternal' | 'appFor' | 'download'
> {
  /**
   * Downloads a file the caller checked (its host, size and checksum are
   * the caller's to check); null in demo mode, which records it instead.
   */
  download(url: string, request: DownloadRequest): Promise<Fetched | null>;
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
  /** The app's own data folder: demo mode still writes files inside it (a plugin's exports), since nothing leaves the app. */
  ownDir?: () => string,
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
  let badge = 0;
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
    attention: (level) => record('attention', level),
    // Only a change: Inbox sets it on every rebuild.
    setBadge: (count) => {
      if (count === badge) return;
      badge = count;
      record('badge', String(count));
    },
    // A second app would outlive the test that started this one.
    relaunch: () => record('relaunch', ''),
    installUpdate: () => record('install', ''),
    // Nothing is fetched: the caller says it was recorded.
    download: async (url) => {
      record('download', url);
      return null;
    },
    writeFiles: async (files) => {
      for (const file of files) record('writeFile', file.path);
      const own = ownDir?.();
      const inside = own
        ? files.filter((file) => file.path.startsWith(own + sep))
        : [];
      if (inside.length) await system.writeFiles(inside);
    },
    setRegistryValues: async (values) => {
      for (const { key } of values) record('registry', key);
    },
    trash: async (paths) => {
      for (const file of paths) record('trash', file);
    },
    records: () => kept,
  };
}
