import { useEffect, useState } from 'react';

/** Whether the window is narrower than `px`, following resizes. */
export function useNarrowerThan(px: number) {
  const [narrow, setNarrow] = useState(() => window.innerWidth < px);
  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${px - 0.02}px)`);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [px]);
  return narrow;
}
