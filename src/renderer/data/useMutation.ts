import { useCallback, useState } from 'react';
import type {
  MutateOptions,
  MutationName,
  MutationParams,
} from '../../shared/data/mutations';

/**
 * A write by registry name. `run` resolves once the change is committed
 * locally; every window then refreshes through data:changed. Undoable writes
 * land on the undo stack unless `options.undoable` is false.
 */
export function useMutation<M extends MutationName>(
  mutation: M,
  options?: MutateOptions,
) {
  const undoable = options?.undoable;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const run = useCallback(
    async (params: MutationParams<M>) => {
      setPending(true);
      setError(undefined);
      try {
        await window.jiraAssistant.data.mutate(mutation, params, { undoable });
      } catch (thrown) {
        setError(thrown instanceof Error ? thrown.message : String(thrown));
      } finally {
        setPending(false);
      }
    },
    [mutation, undoable],
  );
  return { run, pending, error };
}
