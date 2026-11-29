import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  CommandId,
  CommandParams,
  CommandResult,
} from '../../shared/commands';
import type { Topic } from '../../shared/data/topics';
import type { Source } from '../../shared/data/tables';
import { readsMeta } from './readsMeta';
import { isEqual } from '../../shared/equal';
import type { ReadResult } from './useDataQuery';
import { runRead } from './runRead';

/** `value` once it has stopped changing for `delay` ms (by its JSON). */
function useSettled<T>(value: T, delay: number): T {
  const key = JSON.stringify(value);
  const [settled, setSettled] = useState({ key, value });
  useEffect(() => {
    if (key === settled.key) return undefined;
    const timer = setTimeout(() => setSettled({ key, value }), delay);
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react/exhaustive-deps -- `value` is read through its key: a new object with the same JSON mustn't restart the wait
  }, [key, delay]);
  return settled.value;
}

/**
 * A main command that only reads (computes over what's stored, changes
 * nothing: `rules.check`, `rules.saveImpact`), as a data hook: cached like
 * a query under `topic` (what ⌘R syncs), run again when main writes a table
 * it `reads`, and when its params change, once they've rested `settle` ms. `refreshing`
 * while a run is under way or the params haven't settled; the last answer
 * stays meanwhile, and after a failure. `enabled: false` runs nothing.
 */
export function useCommandRead<K extends CommandId>(
  id: K,
  params: CommandParams<K>,
  {
    topic,
    reads,
    settle = 0,
    enabled = true,
  }: {
    topic: Topic;
    /** What it reads, as a query's `reads`: a write to one runs it again. */
    reads: readonly Source[];
    settle?: number;
    enabled?: boolean;
  },
): ReadResult<NonNullable<CommandResult<K>>> {
  const settled = useSettled(params, settle);
  const query = useQuery({
    queryKey: [topic, id, settled],
    meta: readsMeta(reads),
    queryFn: async () => {
      const result = await runRead(id, settled);
      if (result === undefined || result === null)
        throw new Error('Nothing came back.');
      return result as NonNullable<CommandResult<K>>;
    },
    enabled,
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    status: query.data ? 'ready' : query.isError ? 'error' : 'loading',
    refreshing: query.isFetching || !isEqual(params, settled),
    syncedAt: null,
    error:
      query.error instanceof Error
        ? query.error.message
        : query.error
          ? String(query.error)
          : undefined,
  };
}
