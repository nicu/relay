// The app's name, and what it was called before (Relay): where its
// data lived under that name moves to the new one on first launch, so a
// rename never starts the app empty.

import { existsSync, renameSync } from 'node:fs';
import path from 'node:path';

export const APP_NAME = 'Relay';
export const LEGACY_APP_NAME = 'Relay';

/**
 * Moves userData from the old name's folder to the new one's (both under
 * `appData`), when only the old one exists. Call before anything reads
 * userData.
 */
export function moveLegacyUserData(appData: string) {
  const legacy = path.join(appData, LEGACY_APP_NAME);
  const current = path.join(appData, APP_NAME);
  if (!existsSync(legacy) || existsSync(current)) return;
  try {
    renameSync(legacy, current);
  } catch (error) {
    // Left where it is: the app starts as new, the old data untouched.
    console.warn('[app] could not move the old data folder', error);
  }
}
