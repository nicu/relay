import { useEffect, type RefObject } from 'react';

/**
 * Moves focus to `target` on mount and gives it back to what had it on
 * unmount (a sheet or modal closing), if that is still on the page.
 */
export function useReturnFocus(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const back = document.activeElement;
    target.current?.focus();
    return () => {
      if (back instanceof HTMLElement && back.isConnected) back.focus();
    };
  }, [target]);
}
