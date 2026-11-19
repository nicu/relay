// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Capture } from '../../../shared/captures';
import { createCaptureMutations } from '../capture-mutations';

/** A store of captures held in memory: listed, or set aside. */
function fakeStore(ids: string[]) {
  const listed = new Set(ids);
  const aside = new Set<string>();
  return {
    list: () =>
      [...listed].map((id) => ({ id, kind: 'screenshot' }) as Capture),
    remove: (wanted: string[]) =>
      wanted.filter((id) => {
        if (!listed.delete(id)) return false;
        aside.add(id);
        return true;
      }),
    restore: (wanted: string[]) =>
      wanted.filter((id) => {
        if (!aside.delete(id)) return false;
        listed.add(id);
        return true;
      }),
    listed,
  };
}

describe('deleting captures', () => {
  it('sets them aside, and undo brings them back', () => {
    const store = fakeStore(['a', 'b', 'c']);
    const changed = vi.fn();
    const { captureDelete } = createCaptureMutations({
      captures: store,
      changed,
    });
    const plan = captureDelete.undoable!({ ids: ['a', 'b', 'gone'] })!;
    expect(plan.label).toBe('Delete 2 captures');
    expect(plan.done).toBe('Deleted 2 captures');

    const revert = plan.capture();
    plan.apply();
    expect([...store.listed]).toEqual(['c']);
    expect(changed).toHaveBeenCalledTimes(1);

    revert();
    expect([...store.listed].sort()).toEqual(['a', 'b', 'c']);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('has nothing to undo when none of them is there', () => {
    const { captureDelete } = createCaptureMutations({
      captures: fakeStore([]),
      changed: () => undefined,
    });
    expect(captureDelete.undoable!({ ids: ['x'] })).toBeNull();
  });
});
