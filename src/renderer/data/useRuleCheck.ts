import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { RuleCheck } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { topics, type Topic } from '../../shared/data/topics';
import { runCommand } from '../hooks/useCommands';
import { isEqual } from '../../shared/equal';

/** How long edits rest before the check runs again. */
const SETTLE_DELAY = 300;

export interface RuleCheckResult<T> {
  /** The last result; kept while the next one runs, or after it failed. */
  data: T | undefined;
  /** `loading` only before the first result arrives. */
  status: 'loading' | 'ready' | 'error';
  /** A run is in progress (edits since the shown result). */
  running: boolean;
  error: string | undefined;
}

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
 * A number that changes whenever main says `topic` changed: in a query key,
 * it runs a command's read again on that topic too.
 */
function useTopicVersion(topic: Topic): number {
  return (
    useQuery({ queryKey: [topic, 'version'], queryFn: () => Date.now() })
      .data ?? 0
  );
}

/**
 * A main command that reads (computes over stored data, changes nothing),
 * cached like a query under the rules topic: it runs again once its params
 * settle, and when rules or Inbox change.
 */
function useRuleRead<P, T>(
  name: string,
  params: P,
  run: (params: P) => Promise<T | undefined>,
): RuleCheckResult<T> {
  const settled = useSettled(params, SETTLE_DELAY);
  const inbox = useTopicVersion(topics.inbox());
  const query = useQuery({
    queryKey: [topics.rules(), name, settled, inbox],
    queryFn: async () => {
      const result = await run(settled);
      if (result === undefined) throw new Error('Nothing came back.');
      return result;
    },
    placeholderData: keepPreviousData,
  });
  const error =
    query.error instanceof Error
      ? query.error.message
      : query.error
        ? String(query.error)
        : undefined;
  return {
    data: query.data,
    status: query.data ? 'ready' : query.isError ? 'error' : 'loading',
    running: query.isFetching || !isEqual(params, settled),
    error,
  };
}

/**
 * The editor's Heads-up (docs/rules.md › Heads-up): `draft` in its place in
 * the list (`replaces` the saved rule it edits; a new rule goes first)
 * against every other rule as saved.
 */
export function useRuleCheck(
  draft: Rule,
  replaces: string | undefined,
): RuleCheckResult<RuleCheck> {
  return useRuleRead(
    'rules.check',
    { rule: draft, replaces },
    ({ rule, replaces: replaced }) =>
      runCommand('rules.check', {
        rule,
        ...(replaced ? { replaces: replaced } : {}),
      }),
  );
}
