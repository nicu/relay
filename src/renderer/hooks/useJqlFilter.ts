import { useEffect, useMemo, useState } from 'react';
import type { Issue, JqlSearchResult } from '../../shared/data/models';
import type { JqlError, JqlUnsupported } from '../../shared/jql';
import { useJqlSearch } from '../data/useJqlSearch';
import { runCommand } from './useCommands';

/** What a view's JQL filter lets through, and how sure it is. */
export interface JqlFilterState {
  jql: string | undefined;
  /** The keys it lets through; null while it has no answer (all show). */
  keys: ReadonlySet<string> | null;
  /** Where the query can't be read. */
  error: JqlError | null;
  /** The stored copy's answer, which some clause leaves open: what may match. */
  partial: boolean;
  /** The clauses only Jira answers, and why. */
  unsupported: JqlUnsupported[];
  /** Jira is being asked about them. */
  asking: boolean;
  /** Who answered last. */
  source: 'local' | 'jira' | null;
}

/**
 * A view's JQL filter (docs/data-layer.md › JQL): the stored copy answers
 * at once, offline too, kept to the view's issues; when a clause is Jira's,
 * `issues.jqlSearch` asks Jira (online), whose answer replaces it once it
 * comes. Offline it stays partial: the issues that may match.
 */
export function useJqlFilter(
  jql: string | undefined,
  issues: readonly Issue[],
): JqlFilterState {
  const keys = useMemo(() => issues.map((issue) => issue.key), [issues]);
  const local = useJqlSearch(jql, keys);
  const asked = jql ? `${jql}\n${keys.join(',')}` : '';
  const [jira, setJira] = useState<{
    asked: string;
    result: JqlSearchResult | null;
  }>();
  const needsJira = !!local?.partial && !local.error;

  useEffect(() => {
    if (!needsJira || !jql) return;
    let current = true;
    runCommand('issues.jqlSearch', { jql, within: keys, limit: keys.length })
      .then((result) => current && setJira({ asked, result: result ?? null }))
      .catch(() => current && setJira({ asked, result: null }));
    return () => {
      current = false;
    };
  }, [needsJira, jql, keys, asked]);

  return useMemo(() => {
    const answered = needsJira && jira?.asked === asked ? jira.result : null;
    const result = answered?.source === 'jira' ? answered : local;
    return {
      jql,
      keys: result ? new Set(result.issues.map((issue) => issue.key)) : null,
      error: local?.error ?? null,
      partial: !!result?.partial,
      unsupported: local?.unsupported ?? [],
      asking: needsJira && jira?.asked !== asked,
      source: result?.source ?? null,
    };
  }, [jql, local, jira, asked, needsJira]);
}
