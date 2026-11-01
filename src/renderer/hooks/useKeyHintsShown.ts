import { useStore } from './useStore';

/** A palette's key bar follows Show key hints (⌘/), as every list's does. */
export function useKeyHintsShown() {
  return useStore('app.preferences')?.keyHints !== false;
}
