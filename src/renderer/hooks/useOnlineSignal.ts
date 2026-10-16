import { useEffect } from 'react';
import { runCommand } from './useCommands';

/**
 * Tells main when the connection comes back (`app.wentOnline`): Chromium
 * hears it from the system, main has no event for it. Every window reports;
 * main deduplicates the work. Mount once per window.
 */
export function useOnlineSignal() {
  useEffect(() => {
    const onOnline = () => void runCommand('app.wentOnline', undefined);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);
}
