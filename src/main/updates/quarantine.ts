// macOS: the downloaded update carries the quarantine flag a browser would
// set, so Gatekeeper checks the app inside before it first runs
// (docs/updates.md). Electron-free.

import { runProcess } from '../outbound/process';

/** `com.apple.quarantine`'s value: flags, the time in hex seconds, the agent. */
export const quarantineValue = (now: number) =>
  `0081;${Math.floor(now / 1000).toString(16)};Relay;`;

/** Sets the flag on `file` (no shell; xattr by its full path). macOS only. */
export async function quarantine(file: string, now = Date.now()) {
  if (process.platform !== 'darwin') return;
  const { status, stderr } = await runProcess('/usr/bin/xattr', [
    '-w',
    'com.apple.quarantine',
    quarantineValue(now),
    file,
  ]);
  if (status !== 0) throw new Error(stderr.trim() || 'xattr failed.');
}
