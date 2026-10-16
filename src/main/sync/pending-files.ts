// Files added in the app (pasted, dropped), on disk in the account's folder
// until Jira has them: `attachments/pending/<uuid>`, served by the
// attachment scheme meanwhile. Uploaded images move into the attachment
// cache as `<jira id>-full`, so they're never downloaded back.

import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { isLocalAttachment } from '../../shared/attachments';
import type { PendingFiles } from './outbox';

export interface PendingFileStore extends PendingFiles {
  /** Keeps a file added in the app under its local id (`local:<uuid>`). */
  save(localId: string, bytes: Uint8Array): void;
  /** Where it is on disk; null for anything but a local id. */
  pathOf(localId: string): string | null;
  /** Removes the files no waiting op names (at launch). */
  sweep(keep: ReadonlySet<string>): void;
}

export function createPendingFiles(attachmentsDir: string): PendingFileStore {
  const dir = path.join(attachmentsDir, 'pending');
  // `local:<uuid>` → `<uuid>`: checked, so never a path.
  const pathOf = (localId: string) =>
    isLocalAttachment(localId)
      ? path.join(dir, localId.slice('local:'.length))
      : null;
  return {
    pathOf,
    save(localId, bytes) {
      const file = pathOf(localId);
      if (!file) throw new Error('Not a local file id.');
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(file, bytes, { mode: 0o600 });
    },
    read(localId) {
      const file = pathOf(localId);
      try {
        return file ? new Uint8Array(readFileSync(file)) : null;
      } catch {
        return null;
      }
    },
    settle(localId, jiraId, image) {
      const file = pathOf(localId);
      if (!file || !/^\d+$/.test(jiraId)) return;
      try {
        if (image)
          renameSync(file, path.join(attachmentsDir, `${jiraId}-full`));
        else rmSync(file, { force: true });
      } catch {
        // Gone already: nothing to keep.
      }
    },
    sweep(keep) {
      let names: string[] = [];
      try {
        names = readdirSync(dir);
      } catch {
        return;
      }
      for (const name of names) {
        if (!keep.has(`local:${name}`))
          rmSync(path.join(dir, name), { force: true });
      }
    },
  };
}
