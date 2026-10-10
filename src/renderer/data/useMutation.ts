import { useCallback, useState } from 'react';
import type { MutationName, MutationParams } from '../../shared/data/mutations';

/**
 * A write by registry name. `run` resolves once the change is committed
 * locally; every window then refreshes through data:changed.
 */
export function useMutation<M extends MutationName>(mutation: M) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const run = useCallback(
    async (params: MutationParams<M>) => {
      setPending(true);
      setError(undefined);
      try {
        await window.jiraAssistant.data.mutate(mutation, params);
      } catch (thrown) {
        setError(thrown instanceof Error ? thrown.message : String(thrown));
      } finally {
        setPending(false);
      }
    },
    [mutation],
  );
  return { run, pending, error };
}
