import { useEffect, useMemo, useState } from 'react';
import { searchFreeText } from '../../shared/issue-search';
import { stableFound, type SearchFound } from '../../shared/search-page';
import type { IssueSearchResult } from '../../shared/data/models';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import { useSearchComments, useSearchDecisions } from '../data/useSearchPage';
import { cleanIpcError } from '../lib/ipcError';
import type { JiraSearchState } from '../view-models/searchPage';
import { useCommandHandler } from './useCommands';
import { useDebouncedValue } from './useDebouncedValue';
import { errorMessage } from '../../shared/errors';
import { searchJira } from '../data/jiraReads';

/** Typing settles this long before the page searches again. */
const SETTLE_MS = 120;
/** Stored issues the page lists, at most (`searchIssues`' cap). */
const ISSUES = 50;

/** Kinds slower than this show what the others found, rather than wait on. */
const WHOLE_MS = 400;

type Found = SearchFound & { issues: readonly IssueSearchResult[] };
const NOTHING: Found = { issues: [], comments: [], decisions: [] };

/**
 * What the Search page finds for `query`, every kind at once, once typing
 * settles: stored issues (with their operators), comments and
 * descriptions, and decisions.
 *
 * Each kind is its own read, and they answer at different times; the page
 * takes a query's answers whole, once every kind is in (or after WHOLE_MS),
 * showing the last query's until then, so sections never land in waves.
 * A refreshed answer for the same query keeps the order rows were shown in
 * (`stableFound`). `settled` is the query what's shown is for; `loading`
 * while the typed query's answers aren't shown yet; `failed` what went
 * wrong when a kind couldn't be read.
 */
export function useSearchFound(query: string) {
  const typed = useDebouncedValue(query.trim(), SETTLE_MS);
  const issues = useIssueSearch(typed, ISSUES);
  const comments = useSearchComments(typed);
  const decisions = useSearchDecisions(typed);
  const found = useMemo(
    (): Found => ({
      issues: issues.data ?? [],
      comments: comments.data ?? [],
      decisions: decisions.data ?? [],
    }),
    [issues.data, comments.data, decisions.data],
  );
  const answered = [issues, comments, decisions].every(
    (read) => read.data !== undefined || read.status === 'error',
  );

  // A kind that keeps the rest waiting too long: show what's in.
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (answered) return;
    const timer = setTimeout(() => setLate(typed), WHOLE_MS);
    return () => clearTimeout(timer);
  }, [answered, typed]);

  const [shown, setShown] = useState<{ query: string; found: Found } | null>(
    null,
  );
  useEffect(() => {
    if (!answered && late !== typed) return;
    setShown((previous) => ({
      query: typed,
      found: stableFound(
        previous?.query === typed ? previous.found : null,
        found,
      ),
    }));
  }, [answered, late, typed, found]);

  // A kind that couldn't be read says so, rather than finding nothing.
  const failedRead = [issues, comments, decisions].find(
    (read) => read.status === 'error',
  );
  return {
    settled: shown?.query ?? typed,
    found: shown?.found ?? NOTHING,
    loading: shown?.query !== typed,
    failed: failedRead
      ? cleanIpcError(failedRead.error ?? 'The search couldn’t be read.')
      : null,
  };
}

/**
 * Search Jira on the page's query: `search.jira` (main), its issues read
 * from the `searched` list they're kept in, in Jira's order. Its button,
 * ↵ on its row and ⌘K (`search.searchJiraShown`) run it.
 */
export function useSearchJira(query: string, enabled: boolean) {
  const [run, setRun] = useState<{
    query: string;
    status: JiraSearchState['status'];
    keys: string[];
    error?: string;
  }>();
  const searched = useIssueList('searched');
  const words = query.trim();
  // Jira's text search takes words, never operators (a pill's `by:me`).
  const text = searchFreeText(words);

  const search = () => {
    if (!text) return;
    const again = run?.query === words && run.status === 'failed';
    setRun({ query: words, status: 'running', keys: [] });
    searchJira(text, again)
      .then((found) =>
        setRun({ query: words, status: 'done', keys: found?.keys ?? [] }),
      )
      .catch((error: unknown) =>
        setRun({
          query: words,
          status: 'failed',
          keys: [],
          error: cleanIpcError(errorMessage(error)),
        }),
      );
  };
  useCommandHandler('search.searchJiraShown', search, enabled && !!text);

  const jira = useMemo((): JiraSearchState | undefined => {
    if (!run) return undefined;
    const byKey = new Map((searched.data ?? []).map((i) => [i.key, i]));
    return {
      query: run.query,
      status: run.status,
      issues: run.keys.flatMap((key) => byKey.get(key) ?? []),
      error: run.error,
    };
  }, [run, searched.data]);
  return { jira, search };
}
