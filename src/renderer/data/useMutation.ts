import { useCallback, useState } from 'react';
import type {
  MutateOptions,
  MutationName,
  MutationParams,
} from '../../shared/data/mutations';
import { errorMessage } from '../../shared/errors';

/**
 * A write by registry name. `run` resolves once the change is committed
 * locally (with why it failed, if it did: also `error`); every window then
 * refreshes through data:changed. Undoable writes land on the undo stack
 * unless `options.undoable` is false.
 */
export function useMutation<M extends MutationName>(
  mutation: M,
  options?: MutateOptions,
) {
  const undoable = options?.undoable;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const run = useCallback(
    async (params: MutationParams<M>): Promise<string | undefined> => {
      setPending(true);
      setError(undefined);
      try {
        await window.relay.data.mutate(mutation, params, { undoable });
        return undefined;
      } catch (thrown) {
        const message = errorMessage(thrown);
        setError(message);
        return message;
      } finally {
        setPending(false);
      }
    },
    [mutation, undoable],
  );
  return { run, pending, error };
}
