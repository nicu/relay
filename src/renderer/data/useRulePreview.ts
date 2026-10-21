import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  RulePreview,
  TestChange,
  TestResult,
} from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { topics, type Topic } from '../../shared/data/topics';
import { runCommand } from '../hooks/useCommands';

/** How long edits rest before the preview runs again. */
const PREVIEW_DELAY = 300;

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
    // `value` is read through its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
function useRuleCheck<P, T>(
  name: string,
  params: P,
  run: (params: P) => Promise<T | undefined>,
  /** Whether these params can run at all (a change still being picked). */
  complete: (params: P) => boolean = () => true,
): RuleCheckResult<T> {
  const settled = useSettled(params, PREVIEW_DELAY);
  const inbox = useTopicVersion(topics.inbox());
  const query = useQuery({
    queryKey: [topics.rules(), name, settled, inbox],
    queryFn: async () => {
      const result = await run(settled);
      if (result === undefined) throw new Error('Nothing came back.');
      return result;
    },
    enabled: complete(settled),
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
    running:
      query.isFetching ||
      (complete(params) && JSON.stringify(params) !== JSON.stringify(settled)),
    error,
  };
}

/**
 * The editor's Preview (docs/rules.md › Preview): `draft` in its place in
 * the list (`replaces` the saved rule it edits; a new rule goes first),
 * every other enabled rule as saved: examples from its conditions and what
 * it caught in the last 30 days.
 */
export function useRulePreview(
  draft: Rule,
  replaces: string | undefined,
): RuleCheckResult<RulePreview> {
  return useRuleCheck('rules.previewRule', { draft, replaces }, (params) =>
    runCommand('rules.previewRule', params),
  );
}

/**
 * One change against every rule, the draft in its place when given (Test
 * a change…); nothing runs while `change` is null (not complete yet).
 */
export function useRuleTest(
  change: TestChange | null,
  draft: Rule | undefined,
  replaces: string | undefined,
): RuleCheckResult<TestResult> {
  return useRuleCheck(
    'rules.testChange',
    { change, draft, replaces },
    ({ change: tested, ...rest }) =>
      tested
        ? runCommand('rules.testChange', { ...rest, change: tested })
        : Promise.resolve(undefined),
    (params) => params.change !== null,
  );
}
