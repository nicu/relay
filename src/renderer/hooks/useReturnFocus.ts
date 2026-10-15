import { useEffect, type RefObject } from 'react';
import { holdFocus } from '../primitives';

/**
 * Moves focus to `target` on mount and gives it back to what had it on
 * unmount (a sheet or modal closing), if that is still on the page. Without
 * a target it only gives focus back, for callers that pick what to focus.
 */
export function useReturnFocus(target?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const back = holdFocus();
    target?.current?.focus();
    return back;
  }, [target]);
}
