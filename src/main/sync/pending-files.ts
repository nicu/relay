// Files added in the app (pasted, dropped), on disk in the account's folder
// until Jira has them: `attachments/pending/<uuid>`, served by the
// attachment scheme meanwhile. A file pasted into text being written is
// held (`hold`): on disk and shown in the editor, but not attached until
// the text is saved (`take`); held files are forgotten at quit, and the
// next sweep removes them. Uploaded images move into the attachment cache
// as `<jira id>-full`, so they're never downloaded back.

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

/** A held file: what the Attachments list will show once it's attached. */
export interface HeldFile {
  issueKey: string;
  name: string;
  type: string;
  size: number;
}

export interface PendingFileStore extends PendingFiles {
  /** Keeps a file added in the app under its local id (`local:<uuid>`). */
  save(localId: string, bytes: Uint8Array): void;
  /** Keeps a file pasted into text being written, not attached yet. */
  hold(localId: string, bytes: Uint8Array, file: HeldFile): void;
  /** A held file, if it is one. */
  held(localId: string): HeldFile | null;
  /** Takes a held file to attach it (its text is being saved); null if not held. */
  take(localId: string): HeldFile | null;
  /** Holds a file on disk again (its text's save was undone). */
  release(localId: string, file: HeldFile): void;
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
  const save = (localId: string, bytes: Uint8Array) => {
    const file = pathOf(localId);
    if (!file) throw new Error('Not a local file id.');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(file, bytes, { mode: 0o600 });
  };
  const held = new Map<string, HeldFile>();
  return {
    pathOf,
    save,
    hold(localId, bytes, file) {
      save(localId, bytes);
      held.set(localId, file);
    },
    held: (localId) => held.get(localId) ?? null,
    take(localId) {
      const file = held.get(localId) ?? null;
      held.delete(localId);
      return file;
    },
    release(localId, file) {
      held.set(localId, file);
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
        const id = `local:${name}`;
        if (!keep.has(id) && !held.has(id))
          rmSync(path.join(dir, name), { force: true });
      }
    },
  };
}
