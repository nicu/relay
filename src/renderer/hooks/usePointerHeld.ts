import { useEffect, useState } from 'react';

/**
 * Whether a mouse button or touch is held anywhere in the window, while
 * `enabled`: what waits for the press to end (a panel that would move the
 * grid under a drag). Not enabled: false, and nothing is listened to.
 */
export function usePointerHeld(enabled: boolean) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setHeld(false);
      return;
    }
    const down = () => setHeld(true);
    const up = () => setHeld(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', up);
    };
  }, [enabled]);
  return enabled && held;
}
