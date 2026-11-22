import { useEffect, useState } from 'react';

/**
 * The current time, refreshed every `interval` ms (for relative ages), and
 * at once when the window is shown or focused again: its timers stall while
 * the Mac sleeps or the window is hidden, and ages would read from then.
 */
export function useNow(interval = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, interval);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, [interval]);
  return now;
}
