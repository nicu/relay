import { useSyncExternalStore } from 'react';
import type { StoreId, StoreMap } from '../../shared/stores';

// This window's mirror of main's stores, filled lazily and kept current by
// the `store:changed` broadcast.
const values = new Map<StoreId, unknown>();
const listeners = new Map<StoreId, Set<() => void>>();

window.jiraAssistant.stores.onChange((id, value) => {
  values.set(id, value);
  for (const listener of listeners.get(id) ?? []) listener();
});

/** A store's value now, outside rendering (a command handler after a change). */
export function readStore<K extends StoreId>(id: K): StoreMap[K] {
  return read(id);
}

function read<K extends StoreId>(id: K): StoreMap[K] {
  if (!values.has(id)) values.set(id, window.jiraAssistant.stores.get(id));
  return values.get(id) as StoreMap[K];
}

/** Live value of an app-wide store; re-renders when main changes it. */
export function useStore<K extends StoreId>(id: K): StoreMap[K] {
  return useSyncExternalStore(
    (onChange) => {
      let set = listeners.get(id);
      if (!set) listeners.set(id, (set = new Set()));
      set.add(onChange);
      return () => {
        set.delete(onChange);
      };
    },
    () => read(id),
  );
}
