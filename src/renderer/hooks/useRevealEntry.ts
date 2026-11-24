import { useEffect, type RefObject } from 'react';
import { createLocalStore, useLocalStore } from './localStore';

// One per window: the Timesheet entry to bring into view once it's drawn
// (`timers.show`: Show in Timesheet), then forgotten.
const revealing = createLocalStore<string | null>(null);

/** Asks the Timesheet to scroll `id`'s block into view when it shows it. */
export const revealEntry = (id: string) => revealing.set(id);

/**
 * Scrolls the entry asked for (`revealEntry`) into view in `scroller`, once
 * its block is among `drawn` (the ids the calendar draws), after the
 * range's own scroll to the start of the work day.
 */
export function useRevealEntry(
  scroller: RefObject<HTMLElement | null>,
  drawn: readonly string[],
) {
  const id = useLocalStore(revealing);
  const shown = id !== null && drawn.includes(id);
  useEffect(() => {
    if (!shown || id === null) return;
    const block = scroller.current?.querySelector(
      `[data-block-key="${CSS.escape(id)}"]`,
    );
    if (!block) return;
    block.scrollIntoView({ block: 'center', inline: 'nearest' });
    revealing.set(null);
  }, [shown, id, scroller]);
}
