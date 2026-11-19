// Deleting captures (docs/plans/browser-bridge.md › Captures): set aside in
// the captures folder's `deleted/` and undone by bringing them back; the
// system's Trash has them once Relay quits. Nothing reaches Jira.

import type { MutationParams } from '../../shared/data/mutations';
import type { CaptureStore } from '../browser/captures';
import type { MutationImpl } from './mutations';

export function createCaptureMutations(deps: {
  captures: Pick<CaptureStore, 'remove' | 'restore' | 'list'>;
  /** The captures changed, for whoever else shows them. */
  changed: () => void;
}): { captureDelete: MutationImpl<MutationParams<'captureDelete'>> } {
  const remove = (ids: string[]) => {
    const moved = deps.captures.remove(ids);
    if (moved.length > 0) deps.changed();
    return moved;
  };
  return {
    captureDelete: {
      run: ({ ids }) => void remove(ids),
      undoable: ({ ids }) => {
        const known = new Set(deps.captures.list().map((c) => c.id));
        const present = ids.filter((id) => known.has(id));
        if (present.length === 0) return null;
        const what =
          present.length === 1 ? 'capture' : `${present.length} captures`;
        return {
          label: `Delete ${what}`,
          done: `Deleted ${what}`,
          capture: () => () => {
            if (deps.captures.restore(present).length > 0) deps.changed();
          },
          apply: () => void remove(present),
        };
      },
    },
  };
}
