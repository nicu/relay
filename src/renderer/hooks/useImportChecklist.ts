import { useState } from 'react';
import { changedIds, toggledId } from '../../shared/list-page';

/**
 * An import's checklist (`ImportChecklistPresenter`): reads a file with
 * `read`, then holds its preview and what's ticked, at first everything
 * that would change something.
 */
export function useImportChecklist<P extends { entries: { state: string }[] }>(
  read: () => Promise<P | null | undefined>,
  idOf: (entry: P['entries'][number]) => string,
) {
  const [state, setState] = useState<{
    preview: P;
    chosen: ReadonlySet<string>;
  } | null>(null);
  return {
    state,
    start: async () => {
      const preview = await read();
      if (!preview) return;
      setState({ preview, chosen: changedIds(preview.entries, idOf) });
    },
    toggle: (id: string) =>
      setState((now) => now && { ...now, chosen: toggledId(now.chosen, id) }),
    close: () => setState(null),
  };
}
