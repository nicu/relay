import { useSyncExternalStore } from 'react';

/**
 * A value one window keeps for itself (a page's cursor, the open menu), read
 * by any component there and changed from anywhere, inside React or not.
 * App-wide state is a main-owned store instead (`useStore`).
 */
export interface LocalStore<T> {
  get(): T;
  /** Replaces the value; listeners hear only a real change. */
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

export function createLocalStore<T>(initial: T): LocalStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** A local store's value, re-rendering when it changes. */
export function useLocalStore<T>(store: LocalStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
