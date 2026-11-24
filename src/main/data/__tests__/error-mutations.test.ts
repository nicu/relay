// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createErrorLog, errorRefs } from '../../errors/log';
import { createErrorMutations } from '../error-mutations';

vi.mock('electron', () => ({}));

function setup() {
  const errors = createErrorLog(testDatabase());
  const changed = vi.fn();
  errors.onChange(changed);
  const ref = errorRefs.outbox(7);
  const ids = [
    errors.record({ source: 'outbox', ref, key: 'NW-1', message: 'Refused' }),
    errors.record({ source: 'sync', message: 'Offline' }),
    errors.record({ source: 'plugin', message: 'Crashed' }),
  ] as number[];
  changed.mockClear();
  const listed = () =>
    errors.repository.list({}).entries.map((entry) => entry.message);
  return {
    errors,
    ids,
    ref,
    changed,
    listed,
    ...createErrorMutations({ errors }),
  };
}

describe('deleting errors', () => {
  it('drops them, and undo puts them back as they were', () => {
    const { errors, ids, ref, changed, listed, errorDelete } = setup();
    const before = errors.repository.get(ids[0]);
    const plan = errorDelete.undoable!({ ids: [ids[0], ids[1], 999] })!;
    expect(plan.label).toBe('Delete 2 errors');
    expect(plan.done).toBe('Deleted 2 errors');

    const revert = plan.capture();
    plan.apply();
    expect(listed()).toEqual(['Crashed']);
    expect(changed).toHaveBeenCalledTimes(1);

    revert();
    expect(listed().sort()).toEqual(['Crashed', 'Offline', 'Refused']);
    expect(errors.repository.get(ids[0])).toEqual(before);
    expect(changed).toHaveBeenCalledTimes(2);
    // Its ref came back too: the same failure counts onto it again.
    expect(
      errors.record({ source: 'outbox', ref, key: 'NW-1', message: 'Refused' }),
    ).toBe(ids[0]);
    expect(errors.repository.get(ids[0])?.count).toBe(2);
  });

  it('has nothing to undo when none of them is kept', () => {
    const { errorDelete } = setup();
    expect(errorDelete.undoable!({ ids: [999] })).toBeNull();
  });
});

describe('clearing the error log', () => {
  it('drops what was there when asked, and undo puts it back', () => {
    const { errors, listed, errorsClear } = setup();
    const plan = errorsClear.undoable!({})!;
    expect(plan.label).toBe('Clear 3 errors');
    const revert = plan.capture();
    plan.apply();
    expect(listed()).toEqual([]);
    revert();
    expect(listed()).toHaveLength(3);

    // A redo drops the same rows, not one recorded since.
    errors.record({ source: 'sync', message: 'Later' });
    plan.capture();
    plan.apply();
    expect(listed()).toEqual(['Later']);
  });

  it('has nothing to undo on an empty log', () => {
    const { errorsClear } = setup();
    errorsClear.run({});
    expect(errorsClear.undoable!({})).toBeNull();
  });
});
