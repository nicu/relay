import { useEffect } from 'react';
import { runCommand } from './useCommands';

/** The mouse's side buttons, as browsers number them. */
const BACK = 3;
const FORWARD = 4;

/**
 * A mouse's back / forward buttons run `nav.back` / `nav.forward`, like ⌘[
 * and ⌘] (the trackpad's swipe is main's). Mount once per window.
 */
export function useMouseNavigation() {
  useEffect(() => {
    const onMouseUp = (event: MouseEvent) => {
      if (event.button !== BACK && event.button !== FORWARD) return;
      event.preventDefault();
      void runCommand(
        event.button === BACK ? 'nav.back' : 'nav.forward',
        undefined,
      );
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, []);
}
