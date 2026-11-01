import { useEffect, useRef, useState } from 'react';

const SAVED_FLASH = 1500;

/** An editor header's Saved: shows a moment after each save. */
export function useSavedFlash() {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return {
    saved,
    flash: () => {
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    },
  };
}
