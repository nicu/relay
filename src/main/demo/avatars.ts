// The demo people's faces (assets/demo-avatars/: DiceBear's Notionists, CC0).
// Each has the Gravatar URL of their made-up `.example` email, which nothing
// fetches: the demo puts the picture in the avatar cache under that URL, so
// the app draws it through the same path as a Jira avatar, offline.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import alex from '../../../assets/demo-avatars/alex-morgan.png?inline';
import priya from '../../../assets/demo-avatars/priya-nair.png?inline';
import tom from '../../../assets/demo-avatars/tom-becker.png?inline';
import { avatarDir, avatarFile } from '../features/avatar-file';

const gravatar = (email: string) =>
  `https://www.gravatar.com/avatar/${createHash('sha256')
    .update(email.trim().toLowerCase())
    .digest('hex')}`;

/** Each face: its avatar URL and its PNG as a data URL. */
const FACES = {
  alex: { url: gravatar('alex@northwind.example'), png: alex },
  priya: { url: gravatar('priya@northwind.example'), png: priya },
  tom: { url: gravatar('tom@northwind.example'), png: tom },
};

/** A demo person's avatar URL (Sam has none: the demo keeps one initials face). */
export const demoAvatar = (who: keyof typeof FACES) => FACES[who].url;

const bytesOf = (dataUrl: string) =>
  Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

/**
 * Puts the faces in an account folder's avatar cache at every launch: Clear
 * data takes them only until the next one, and new pictures replace old.
 */
export function placeDemoAvatars(dataDir: string) {
  const dir = avatarDir(dataDir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const { url, png } of Object.values(FACES)) {
    writeFileSync(avatarFile(dir, url), bytesOf(png), { mode: 0o600 });
  }
}
