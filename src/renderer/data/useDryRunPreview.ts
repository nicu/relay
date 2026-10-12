import { useCallback, useEffect, useRef, useState } from 'react';
import type { Rule } from '../../shared/rules/model';
import type { DryRunPreview } from '../../shared/rules/preview';
import { runCommand } from '../hooks/useCommands';

export interface DryRunState {
  /** The last preview; kept while a re-run is in progress or after it failed. */
  data: DryRunPreview | undefined;
  /** `loading` only before the first preview arrives. */
  status: 'loading' | 'ready' | 'error';
  running: boolean;
  /** Why the last run failed; with `data`, that data is stale. */
  error: string | undefined;
  /** `data` is from an earlier run: the latest one failed. */
  stale: boolean;
  /** Runs the same rules again. */
  rerun: () => void;
  /**
   * Applies the kept changes of `itemIds` (`rules.applyPreview`), then runs
   * again. Resolves to how many items changed.
   */
  apply: (itemIds: string[]) => Promise<number>;
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * A dry run of the given rules (all enabled ones when absent), shown as Needs
 * me would look. Nothing changes until `apply`. Main computes it on demand
 * (`rules.preview`), so this is a command, not a cached query.
 */
export function useDryRunPreview(
  ruleIds: string[] | undefined,
  /** A new value runs again (a repeat of ⌘R from elsewhere). */
  nonce: unknown,
  /** An unsaved rule to run alone instead (read-only: no `apply`). */
  draft?: Rule,
): DryRunState {
  const [data, setData] = useState<DryRunPreview>();
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState(true);
  const [runs, setRuns] = useState(0);
  const ids = useRef(ruleIds);
  ids.current = ruleIds;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const key = ruleIds?.join() ?? '*';

  useEffect(() => {
    let live = true;
    setRunning(true);
    runCommand(
      'rules.preview',
      draftRef.current
        ? { draft: draftRef.current }
        : ids.current
          ? { ruleIds: ids.current }
          : undefined,
    )
      .then((preview) => {
        if (!live) return;
        if (preview) {
          setData(preview);
          setError(undefined);
        } else {
          setError('The dry run returned nothing.');
        }
      })
      .catch((reason: unknown) => {
        if (live) setError(message(reason));
      })
      .finally(() => {
        if (live) setRunning(false);
      });
    return () => {
      live = false;
    };
  }, [key, nonce, runs]);

  // Running from the click on, so nothing can apply before the effect starts.
  const rerun = useCallback(() => {
    setRunning(true);
    setRuns((n) => n + 1);
  }, []);
  const apply = useCallback(
    async (itemIds: string[]) => {
      const changed = await runCommand('rules.applyPreview', {
        ruleIds: ids.current,
        itemIds,
      });
      rerun();
      return changed ?? 0;
    },
    [rerun],
  );

  return {
    data,
    status: data ? 'ready' : error ? 'error' : 'loading',
    running,
    error,
    stale: !!data && !!error,
    rerun,
    apply,
  };
}
