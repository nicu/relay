// Installing the browser extension's native host (docs/plans/browser-bridge.md
// › Transport): a launcher in `userData` that starts Relay as the host, and
// the manifest that names it, for our extension only. macOS and Linux find
// the manifest in each Chromium browser's `NativeMessagingHosts` folder;
// Windows through a registry key per browser naming one manifest in
// `userData`. What to write is worked out here; `context.outbound` writes it
// (demo mode records it).

import path from 'node:path';
import { EXTENSION_ID, NATIVE_HOST } from '../../shared/browser';

/** How the host runs: the app binary, its arguments, its environment. */
export interface HostCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** A file to write, with its mode. */
export interface HostFile {
  path: string;
  content: string;
  mode: number;
}

/** A registry key (under HKEY_CURRENT_USER) whose default value is set. */
export interface HostRegistryValue {
  key: string;
  value: string;
}

/** Each Chromium browser's folder under the user's config (macOS, Linux). */
const FOLDERS: Record<'darwin' | 'linux', [string, string][]> = {
  darwin: [
    ['Google Chrome', 'Library/Application Support/Google/Chrome'],
    ['Chrome Canary', 'Library/Application Support/Google/Chrome Canary'],
    ['Chromium', 'Library/Application Support/Chromium'],
    ['Brave', 'Library/Application Support/BraveSoftware/Brave-Browser'],
    ['Microsoft Edge', 'Library/Application Support/Microsoft Edge'],
  ],
  linux: [
    ['Google Chrome', '.config/google-chrome'],
    ['Chromium', '.config/chromium'],
    ['Brave', '.config/BraveSoftware/Brave-Browser'],
    ['Microsoft Edge', '.config/microsoft-edge'],
  ],
};

/**
 * Each Chromium browser on Windows: its folder under %LOCALAPPDATA% (it's
 * installed, or was run) and the registry key it reads native hosts from.
 * Canary reads Chrome's.
 */
const WINDOWS: [string, string, string][] = [
  ['Google Chrome', 'Google\\Chrome\\User Data', 'Software\\Google\\Chrome'],
  [
    'Chrome Canary',
    'Google\\Chrome SxS\\User Data',
    'Software\\Google\\Chrome',
  ],
  ['Chromium', 'Chromium\\User Data', 'Software\\Chromium'],
  [
    'Brave',
    'BraveSoftware\\Brave-Browser\\User Data',
    'Software\\BraveSoftware\\Brave-Browser',
  ],
  ['Microsoft Edge', 'Microsoft\\Edge\\User Data', 'Software\\Microsoft\\Edge'],
];

/** A shell word that stays one word, whatever it holds. */
const quote = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

/** The launcher Chrome runs (macOS, Linux): Relay as the host, Chrome's arguments after. */
export function launcherScript(host: HostCommand) {
  const env = Object.entries(host.env ?? {}).map(
    ([name, value]) => `${name}=${quote(value)} `,
  );
  const words = [host.command, ...host.args].map(quote).join(' ');
  return `#!/bin/sh\n${env.join('')}exec ${words} "$@"\n`;
}

/**
 * The launcher on Windows, a batch file: Relay as the host, Chrome's
 * arguments after. A Windows path holds no `"`; `%` would expand, so it's
 * doubled.
 */
export function launcherBatch(host: HostCommand) {
  const word = (text: string) => `"${text.replaceAll('%', '%%')}"`;
  const env = Object.entries(host.env ?? {}).map(
    ([name, value]) => `set "${name}=${value.replaceAll('%', '%%')}"\r\n`,
  );
  const words = [host.command, ...host.args].map(word).join(' ');
  return `@echo off\r\n${env.join('')}${words} %*\r\n`;
}

/** The manifest naming the launcher, for our extension only. */
export const hostManifest = (launcher: string) =>
  `${JSON.stringify(
    {
      name: NATIVE_HOST,
      description: 'Relay’s browser bridge',
      path: launcher,
      type: 'stdio',
      allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
    },
    null,
    2,
  )}\n`;

/** Where the host's files go on this computer. */
export interface HostPlaces {
  /** The launcher, in `userData`. */
  launcher: string;
  /** Each browser found, and where its manifest is (Windows: the one in `userData`). */
  manifests: { browser: string; path: string }[];
  /** Windows: the registry keys naming the manifest, one per browser family. */
  registry: string[];
}

/** Where the host goes for the browsers found; null on an OS not supported. */
export function hostPlaces(options: {
  platform: NodeJS.Platform;
  home: string;
  userData: string;
  /** Windows: %LOCALAPPDATA%. */
  localAppData?: string;
  /** Whether a browser's folder is there (it's installed, or was run). */
  exists: (dir: string) => boolean;
}): HostPlaces | null {
  const { platform, userData } = options;
  if (platform === 'win32') {
    const local = options.localAppData;
    if (!local) return null;
    const found = WINDOWS.filter(([, dir]) =>
      options.exists(path.win32.join(local, dir)),
    );
    const manifest = path.win32.join(userData, `${NATIVE_HOST}.json`);
    return {
      launcher: path.win32.join(userData, 'browser-host.cmd'),
      manifests: found.map(([browser]) => ({ browser, path: manifest })),
      registry: [
        ...new Set(
          found.map(
            ([, , key]) => `${key}\\NativeMessagingHosts\\${NATIVE_HOST}`,
          ),
        ),
      ],
    };
  }
  if (platform !== 'darwin' && platform !== 'linux') return null;
  return {
    launcher: path.join(userData, 'browser-host'),
    manifests: FOLDERS[platform]
      .map(([browser, dir]) => ({
        browser,
        root: path.join(options.home, dir),
      }))
      .filter(({ root }) => options.exists(root))
      .map(({ browser, root }) => ({
        browser,
        path: path.join(root, 'NativeMessagingHosts', `${NATIVE_HOST}.json`),
      })),
    registry: [],
  };
}

/**
 * What installing writes: the launcher, then the manifests, and on Windows
 * the registry values naming the manifest; or why it can't (an OS not
 * supported, no Chromium browser found).
 */
export function hostFiles(options: {
  platform: NodeJS.Platform;
  home: string;
  userData: string;
  localAppData?: string;
  host: HostCommand;
  exists: (dir: string) => boolean;
}):
  | {
      ok: true;
      files: HostFile[];
      registry: HostRegistryValue[];
      browsers: string[];
    }
  | { ok: false; error: string } {
  const places = hostPlaces(options);
  if (!places)
    return {
      ok: false,
      error: 'The browser bridge works on macOS, Windows and Linux.',
    };
  if (places.manifests.length === 0)
    return {
      ok: false,
      error: 'No Chrome, Chromium, Brave or Edge was found for this user.',
    };
  const windows = options.platform === 'win32';
  const manifestFiles = [...new Set(places.manifests.map((m) => m.path))];
  return {
    ok: true,
    browsers: places.manifests.map((m) => m.browser),
    files: [
      {
        path: places.launcher,
        content: windows
          ? launcherBatch(options.host)
          : launcherScript(options.host),
        mode: 0o700,
      },
      ...manifestFiles.map((file) => ({
        path: file,
        content: hostManifest(places.launcher),
        mode: 0o644,
      })),
    ],
    registry: places.registry.map((key) => ({
      key,
      value: manifestFiles[0],
    })),
  };
}
