import { useSyncExternalStore } from 'react';
import type { StoreId, StoreMap } from '../../shared/stores';

// This window's mirror of main's stores, filled lazily and kept current by
// the `store:changed` broadcast.
const values = new Map<StoreId, unknown>();
const listeners = new Map<StoreId, Set<() => void>>();
const anyListeners = new Set<() => void>();

window.relay.stores.onChange((id, value) => {
  values.set(id, value);
  for (const listener of listeners.get(id) ?? []) listener();
  for (const listener of anyListeners) listener();
});

/**
 * Hears every store's change (an open menu reading its rows again, so it
 * never shows other than the data). Returns the way to stop.
 */
export function onStoreChange(listener: () => void): () => void {
  anyListeners.add(listener);
  return () => {
    anyListeners.delete(listener);
  };
}

/** A store's value now, outside rendering (a command handler after a change). */
export function readStore<K extends StoreId>(id: K): StoreMap[K] {
  return read(id);
}

function read<K extends StoreId>(id: K): StoreMap[K] {
  if (!values.has(id)) values.set(id, window.relay.stores.get(id));
  return values.get(id) as StoreMap[K];
}

/** Live value of an app-wide store; re-renders when main changes it. */
export function useStore<K extends StoreId>(id: K): StoreMap[K] {
  return useSyncExternalStore(subscriber(id), () => read(id));
}

/** One subscribe per store, so a render doesn't subscribe again. */
const subscribers = new Map<StoreId, (onChange: () => void) => () => void>();
function subscriber(id: StoreId) {
  let subscribe = subscribers.get(id);
  if (!subscribe) {
    subscribe = (onChange) => {
      let set = listeners.get(id);
      if (!set) listeners.set(id, (set = new Set()));
      set.add(onChange);
      return () => {
        set.delete(onChange);
      };
    };
    subscribers.set(id, subscribe);
  }
  return subscribe;
}
