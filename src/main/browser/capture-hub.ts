// The captures folder as the app holds it (docs/plans/browser-bridge.md ›
// Captures): one store for every account, and who to tell when it changes
// (the open account's windows, through its `captures` topic). Electron-free.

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
