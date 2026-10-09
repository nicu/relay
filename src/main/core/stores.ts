import { webContents } from 'electron';
import { BUS_IPC } from '../../shared/bridge';
import type { StoreId, StoreMap } from '../../shared/stores';

type Listener = <K extends StoreId>(id: K, value: StoreMap[K]) => void;

/**
 * App-wide live state. Main owns every value; each change is broadcast to all
 * windows (and to main-side listeners such as the menu builder).
 */
export class StoreHub {
  private values = new Map<StoreId, unknown>();
  private listeners = new Set<Listener>();

  define<K extends StoreId>(id: K, initial: StoreMap[K]) {
    if (this.values.has(id)) throw new Error(`Store ${id} is already defined.`);
    this.values.set(id, initial);
  }

  get<K extends StoreId>(id: K): StoreMap[K] {
    if (!this.values.has(id)) throw new Error(`Store ${id} is not defined.`);
    return this.values.get(id) as StoreMap[K];
  }

  set<K extends StoreId>(id: K, value: StoreMap[K]) {
    this.values.set(id, value);
    for (const contents of webContents.getAllWebContents()) {
      if (!contents.isDestroyed())
        contents.send(BUS_IPC.storeChanged, id, value);
    }
    for (const listener of this.listeners) listener(id, value);
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
