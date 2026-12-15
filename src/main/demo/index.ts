// Demo mode: RELAY_DEMO=<folder> runs the app on its own data in that folder,
// seeded with a made-up team, offline, with secrets in memory. Nothing reaches
// Jira or the keychain, so end-to-end tests and the guides' screenshots run
// the real app against it (docs/testing.md).
//
// RELAY_DEMO_JIRA=<origin> (only with RELAY_DEMO, only on this machine) puts
// it online against a fake Jira there (e2e/fake-jira/): the site points at
// it, and it is the one host anything in main reaches.

import { app, autoUpdater, net, session } from 'electron';
import path from 'node:path';
import type { Secrets, SecretName } from '../secrets';
import type { FramePreview } from '../windows/frame';
import { demoNow, shiftClock } from './clock';
import {
  demoAllows,
  fakeJiraOrigin,
  guardFetch,
  guardNodeHttp,
  unreachable,
} from './network';

export const DEMO_DIR = process.env.RELAY_DEMO
  ? path.resolve(process.env.RELAY_DEMO)
  : null;

/** The fake Jira the demo talks to, or null: offline. */
export const DEMO_JIRA = DEMO_DIR
  ? fakeJiraOrigin(process.env.RELAY_DEMO_JIRA)
  : null;

const FRAMES: readonly FramePreview[] = [
  'macos',
  'windows',
  'linux',
  'linux-native',
];

/**
 * RELAY_DEMO_FRAME=macos (only with RELAY_DEMO): every window drawn with
 * another platform's frame from the start, as the Developer menu's preview
 * does, so the Guide's shots show a Mac on any computer (e2e/guides/).
 */
/** RELAY_DEMO_NOW set: windows follow main's shifted clock (`demoNow`). */
export const DEMO_CLOCK =
  DEMO_DIR !== null && demoNow(process.env.RELAY_DEMO_NOW) !== null;

export const DEMO_FRAME = DEMO_DIR
  ? FRAMES.find((frame) => frame === process.env.RELAY_DEMO_FRAME)
  : undefined;

/**
 * RELAY_DEMO_MOUSE=off (only with RELAY_DEMO; e2e sets it): windows ignore
 * the computer's own mouse. Playwright's reaches the page all the same, but
 * a real cursor over a test window, or another test's window opening over
 * it, would take away the hover a test set, and what it reveals.
 */
const DEMO_NO_MOUSE =
  DEMO_DIR !== null && process.env.RELAY_DEMO_MOUSE === 'off';

const replace = (target: object, name: string, value: unknown) =>
  Object.defineProperty(target, name, {
    value,
    configurable: true,
    writable: true,
  });

/**
 * Before anything reads userData or the network: the demo's own folder,
 * offline, or online with the fake Jira as the only host.
 */
export function prepareDemo() {
  if (!DEMO_DIR) return;
  if (process.env.RELAY_DEMO_JIRA && !DEMO_JIRA)
    console.warn('[demo] RELAY_DEMO_JIRA is not on this machine; offline');
  // Before the seed reads the time: the same days every run.
  const start = demoNow(process.env.RELAY_DEMO_NOW);
  if (start !== null) shiftClock(start, globalThis);
  app.setPath('userData', DEMO_DIR);
  if (DEMO_NO_MOUSE)
    app.on('browser-window-created', (_event, win) =>
      win.setIgnoreMouseEvents(true),
    );
  const allows = demoAllows(DEMO_JIRA ? [DEMO_JIRA] : []);
  try {
    // Offline unless there's the fake to reach; a test may say otherwise.
    replace(net, 'isOnline', () => DEMO_JIRA !== null);
    replace(net, 'fetch', guardFetch(net.fetch.bind(net), allows));
    const request = net.request.bind(net);
    replace(net, 'request', (options: Parameters<typeof net.request>[0]) => {
      const target =
        typeof options === 'string'
          ? options
          : (options.url ??
            `${options.protocol ?? 'https:'}//${options.hostname ?? options.host ?? ''}`);
      if (!allows(target)) throw unreachable(target).cause;
      return request(options);
    });
    // Squirrel's update check is native: it never runs here.
    replace(autoUpdater, 'checkForUpdates', () =>
      autoUpdater.emit('error', new Error('No updates in demo mode.')),
    );
  } catch (error) {
    console.warn('[demo] could not guard Electron’s network', error);
  }
  globalThis.fetch = guardFetch(globalThis.fetch, allows);
  guardNodeHttp(allows);
  void app.whenReady().then(() => {
    const own = session.defaultSession;
    replace(own, 'fetch', guardFetch(own.fetch.bind(own), allows));
  });
}

/** Secrets kept in memory: the demo never touches the keychain. */
export function demoSecrets(): Secrets {
  const values = new Map<SecretName, string>([
    ['jira.apiToken', 'demo-token'],
    ['calendar.feedUrl', 'https://calendar.example.com/ical/demo/basic.ics'],
  ]);
  return {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
}
