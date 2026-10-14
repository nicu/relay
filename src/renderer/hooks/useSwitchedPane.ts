import { useState } from 'react';

/**
 * Which pane a switched side panel shows. The one chosen lasts until
 * `reset` changes (any new selection, even back to an earlier one); then
 * the panel shows `preferred` when it's offered, else the first pane.
 * Nothing is kept per selection.
 */
export function useSwitchedPane<V extends string>(
  ids: readonly V[],
  { preferred, reset }: { preferred?: V; reset: unknown },
) {
  const [chosen, setChosen] = useState<{ id: V | null; reset: unknown }>({
    id: null,
    reset,
  });
  // A change of `reset` forgets the choice (React's adjust-during-render).
  if (chosen.reset !== reset) setChosen({ id: null, reset });
  const fallback =
    preferred !== undefined && ids.includes(preferred) ? preferred : ids[0];
  const shown =
    chosen.reset === reset && chosen.id !== null && ids.includes(chosen.id)
      ? chosen.id
      : fallback;
  const show = (id: V) => setChosen({ id, reset });
  return [shown, show] as const;
}
