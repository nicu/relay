import { webContents } from 'electron';
import type { Scope } from '../account/scope';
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

  // Stores an account defined, whose account has closed: their last value
  // stays readable until the next account defines them again.
  private released = new Set<StoreId>();

  define<K extends StoreId>(id: K, initial: StoreMap[K]) {
    if (this.released.delete(id)) {
      this.set(id, initial);
      return;
    }
    if (this.values.has(id)) throw new Error(`Store ${id} is already defined.`);
    this.values.set(id, initial);
  }

  /**
   * The same hub, whose stores defined through it are the account's: when
   * `scope` closes they keep their value until defined again, and its
   * listeners go.
   */
  scoped(scope: Scope): StoreHub {
    const define: StoreHub['define'] = (id, initial) => {
      this.define(id, initial);
      scope.add(() => this.released.add(id));
    };
    const subscribe: StoreHub['subscribe'] = (listener) => {
      const unsubscribe = this.subscribe(listener);
      scope.add(unsubscribe);
      return unsubscribe;
    };
    // Work of a closed account finishing late never shows in the next one.
    const set: StoreHub['set'] = (id, value) => {
      if (!scope.closed) this.set(id, value);
    };
    return Object.assign(Object.create(this) as StoreHub, {
      define,
      subscribe,
      set,
    });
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
