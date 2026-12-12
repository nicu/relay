// Where an avatar's picture is kept on disk (features/avatars.ts): Electron-free,
// so the demo can put its people's faces there before anything reads them.

import { createHash } from 'node:crypto';
import path from 'node:path';

/** The account folder's avatar cache. */
export const avatarDir = (dataDir: string) => path.join(dataDir, 'avatars');

/** An avatar URL's file, named by its hash: never a path, whatever the URL holds. */
export const avatarFile = (dir: string, url: string) =>
  path.join(dir, createHash('sha256').update(url).digest('hex'));
