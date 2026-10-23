// Demo mode (branch demo-guide only): RELAY_DEMO=<folder> runs the app on
// its own data in that folder, seeded with a made-up team, offline, with
// secrets in memory; RELAY_DEMO_SCRIPT=<name> then walks a page and saves
// screenshots and videos to RELAY_DEMO_OUT (default <folder>/captures).

import { app, net } from 'electron';
import path from 'node:path';
import type { Secrets, SecretName } from '../secrets';

export const DEMO_DIR = process.env.RELAY_DEMO
  ? path.resolve(process.env.RELAY_DEMO)
  : null;

/** Before anything reads userData or the network: the demo's own folder, offline. */
export function prepareDemo() {
  if (!DEMO_DIR) return;
  app.setPath('userData', DEMO_DIR);
  // Every check for the network says no, and nothing reaches Jira.
  try {
    Object.defineProperty(net, 'isOnline', { value: () => false });
  } catch (error) {
    console.warn('[demo] could not force offline', error);
  }
  globalThis.fetch = () =>
    Promise.reject(
      Object.assign(new TypeError('fetch failed'), {
        cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), {
          code: 'ENOTFOUND',
        }),
      }),
    );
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
