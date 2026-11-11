import { useEffect, useRef, type RefObject } from 'react';
import {
  addFindSource,
  findSourceChanged,
  type FindSource,
} from '../lib/findSources';

/**
 * Makes a virtual list a find source (`lib/findSources`) while it has
 * `findText`: ⌘F searches its items' text from data, rows out of sight
 * included, and `reveal` scrolls one in when its match becomes current.
 * Nothing is computed until the find bar asks.
 */
export function useFindSource<T>({
  element,
  items,
  getKey,
  findText,
  rowOf,
  reveal,
}: {
  element: RefObject<HTMLElement | null>;
  items: readonly T[];
  getKey: (item: T) => string;
  findText: ((item: T) => string) | undefined;
  rowOf: (key: string) => HTMLElement | null;
  reveal: (index: number) => void;
}) {
  const latest = useRef({ items, getKey, findText, rowOf, reveal });
  latest.current = { items, getKey, findText, rowOf, reveal };
  const on = !!findText;

  useEffect(() => {
    if (!on) return undefined;
    const indexOf = (key: string) => {
      const { items: all, getKey: keyOf } = latest.current;
      return all.findIndex((item) => keyOf(item) === key);
    };
    const source: FindSource = {
      element: () => element.current,
      keys: () => latest.current.items.map(latest.current.getKey),
      textAt: (index) => {
        const item = latest.current.items[index];
        return item === undefined
          ? ''
          : (latest.current.findText?.(item) ?? '');
      },
      rowOf: (key) => latest.current.rowOf(key),
      reveal: (key) => {
        const index = indexOf(key);
        if (index >= 0) latest.current.reveal(index);
      },
    };
    return addFindSource(source);
  }, [on, element]);

  // Items came, went or moved: an open find bar searches again.
  const signature = on ? items.map(getKey).join('\n') : '';
  useEffect(() => {
    if (signature) findSourceChanged();
  }, [signature]);
}
