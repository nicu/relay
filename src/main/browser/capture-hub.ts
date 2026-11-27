// The captures folder as the app holds it (docs/plans/browser-bridge.md ›
// Captures): one store for every account, and who to tell when it changes
// (the open account's windows, through its `captures` topic). Electron-free.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { WriteCall } from '../data/mutations';
import { createCaptureStore, type CaptureStore } from './captures';

export interface CaptureHub {
  /** The folder itself (Show Captures Folder). */
  dir: string;
  store: CaptureStore;
  /** Something was saved, deleted or brought back. */
  changed(): void;
  /** Told on every change, until the returned function runs. */
  onChange(listener: () => void): () => void;
}

export function createCaptureHub(dir: string): CaptureHub {
  const listeners = new Set<() => void>();
  return {
    dir,
    store: createCaptureStore({ dir }),
    changed: () => {
      for (const listener of listeners) listener();
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * The writes that attach a capture's files to an issue (one
 * `issueAttachmentAdd` each, through the outbox): `captures.attach` and a
 * change set's `attachCapture` both make them. Throws a sentence for a
 * capture the folder doesn't hold, or a recording that kept its secrets.
 */
export function captureAttachCalls(
  store: Pick<CaptureStore, 'attachable'>,
  id: string,
  key: string,
): Extract<WriteCall, { mutation: 'issueAttachmentAdd' }>[] {
  const found = store.attachable(id);
  if (!found || found.files.length === 0)
    throw new Error(`No capture ${id}: list them with the Captures page.`);
  if (found.capture.kind === 'recording' && found.capture.unredacted)
    throw new Error(
      'This recording kept its secrets (redact: false), so it isn’t attached to Jira. Record it again with secrets redacted.',
    );
  return found.files.map((file) => ({
    mutation: 'issueAttachmentAdd' as const,
    params: {
      key,
      id: `local:${randomUUID()}`,
      name: file.name,
      type: file.type,
      data: new Uint8Array(readFileSync(file.path)),
    },
  }));
}
