// Deleting from the error log (docs/data-layer.md › Error log): `errorDelete`
// drops some errors, `errorsClear` every one there is when it's asked. Both
// are undo steps that put the rows back as they were (id, ref, count and
// all), so an error that happens again still counts onto its row. Local only.

import type { MutationParams } from '../../shared/data/mutations';
import type { ErrorLog } from '../errors/log';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type ErrorMutations = {
  errorDelete: MutationImpl<MutationParams<'errorDelete'>>;
  errorsClear: MutationImpl<MutationParams<'errorsClear'>>;
};

const errorsText = (n: number) => (n === 1 ? 'error' : `${n} errors`);

export function createErrorMutations({
  errors,
}: {
  errors: Pick<ErrorLog, 'repository' | 'changed'>;
}): ErrorMutations {
  const { repository } = errors;
  const remove = (ids: readonly number[]) => {
    if (repository.remove(ids) > 0) errors.changed();
  };

  /** Drops these rows; undo puts back what each was just before. */
  const plan = (
    ids: readonly number[],
    verb: 'Delete' | 'Clear',
  ): UndoPlan | null => {
    if (ids.length === 0) return null;
    const what = errorsText(ids.length);
    return {
      label: `${verb} ${what}`,
      done: `${verb === 'Delete' ? 'Deleted' : 'Cleared'} ${what}`,
      capture: () => {
        const rows = repository.snapshot(ids);
        return () => {
          if (repository.restore(rows) > 0) errors.changed();
        };
      },
      apply: () => remove(ids),
    };
  };

  /** The asked-for errors still kept, so redo drops the same rows. */
  const present = (ids: readonly number[]) =>
    repository.snapshot(ids).map((row) => row.id);

  return {
    errorDelete: {
      run: ({ ids }) => remove(ids),
      undoable: ({ ids }) => plan(present(ids), 'Delete'),
    },
    errorsClear: {
      run: () => {
        if (repository.count() === 0) return;
        repository.clear();
        errors.changed();
      },
      // Every error kept now: one recorded after it isn't part of the step.
      undoable: () =>
        plan(
          repository.snapshot().map((row) => row.id),
          'Clear',
        ),
    },
  };
}
