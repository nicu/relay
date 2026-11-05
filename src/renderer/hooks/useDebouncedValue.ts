import { useEffect, useState } from 'react';

/**
 * `value` once it has held still for `ms`: what's typed, read after a pause
 * instead of on every key (a search that asks another process).
 */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
