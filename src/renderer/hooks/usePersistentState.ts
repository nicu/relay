import { useCallback, useState } from 'react';
import { readAccountItem, writeAccountItem } from './accountStorage';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = readAccountItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/**
 * useState that survives reloads; scoped to this window's renderer storage
 * and the shown account (accountStorage.ts).
 * A new `key` reads that key's value (one width per panel variant).
 */
export function usePersistentState<T>(key: string, fallback: T) {
  const [state, setState] = useState(() => ({
    key,
    value: read(key, fallback),
  }));
  let value = state.value;
  if (state.key !== key) {
    value = read(key, fallback);
    setState({ key, value });
  }

  const update = useCallback(
    (next: T | ((previous: T) => T)) => {
      setState((previous) => {
        // The render that changed the key has already read its value.
        const current = previous.value;
        const resolved =
          typeof next === 'function'
            ? (next as (previous: T) => T)(current)
            : next;
        try {
          writeAccountItem(key, JSON.stringify(resolved));
        } catch {
          // Storage unavailable: keep the in-memory value.
        }
        return { key, value: resolved };
      });
    },
    [key],
  );

  return [value, update] as const;
}
