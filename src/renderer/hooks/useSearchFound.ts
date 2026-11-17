import { useEffect, useMemo, useState } from 'react';
import { searchFreeText } from '../../shared/issue-search';
import {
  CODE_HIT_KINDS,
  relatedNotFound,
  stableFound,
  type SearchFound,
} from '../../shared/search-page';
import type { IssueSearchResult } from '../../shared/data/models';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import { useKnowledgeSearch } from '../data/useKnowledge';
import {
  useSearchComments,
  useSearchDocs,
  useSearchRelated,
} from '../data/useSearchPage';
import { cleanIpcError } from '../lib/ipcError';
import type { JiraSearchState } from '../view-models/searchPage';
import { runCommand, useCommandHandler } from './useCommands';
import { useDebouncedValue } from './useDebouncedValue';

/** Typing settles this long before the page searches again. */
const SETTLE_MS = 120;
/** Stored issues the page lists, at most (`searchIssues`' cap). */
const ISSUES = 50;

const NO_CODE = { hits: [], files: [] };
const NO_DOCS = { docs: [], decisions: [] };

/** Kinds slower than this show what the others found, rather than wait on. */
const WHOLE_MS = 400;

type Found = SearchFound & { issues: readonly IssueSearchResult[] };
const NOTHING: Found = {
  issues: [],
  related: [],
  comments: [],
  code: NO_CODE,
  docs: NO_DOCS,
};

/**
 * What the Search page finds for `query`, every kind at once, once typing
 * settles: stored issues (with their operators), comments and
 * descriptions, issues related by meaning (the plain words), commits and
 * code (the plain words: product knowledge has no operators), docs and
 * decisions.
 *
 * Each kind is its own read, and they answer at different times; the page
 * takes a query's answers whole, once every kind is in (or after WHOLE_MS),
 * showing the last query's until then, so sections never land in waves.
 * A refreshed answer for the same query keeps the order rows were shown in
 * (`stableFound`). `settled` is the query what's shown is for; `loading`
 * while the typed query's answers aren't shown yet.
 */
export function useSearchFound(query: string) {
  const typed = useDebouncedValue(query.trim(), SETTLE_MS);
  const words = searchFreeText(typed);
  const issues = useIssueSearch(typed, ISSUES);
  const comments = useSearchComments(typed);
  const code = useKnowledgeSearch(words, CODE_HIT_KINDS);
  const docs = useSearchDocs(typed);
  const related = useSearchRelated(words);
  const found = useMemo(
    (): Found => ({
      issues: issues.data ?? [],
      related: relatedNotFound(
        related.data?.issues ?? [],
        new Set((issues.data ?? []).map((issue) => issue.key)),
      ),
      comments: comments.data ?? [],
      code: code.data ?? NO_CODE,
      docs: docs.data ?? NO_DOCS,
    }),
    [issues.data, related.data, comments.data, code.data, docs.data],
  );
  const answered = [issues, comments, code, docs, related].every(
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

  return {
    settled: shown?.query ?? typed,
    found: shown?.found ?? NOTHING,
    loading: shown?.query !== typed,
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
    setRun({ query: words, status: 'running', keys: [] });
    runCommand('search.jira', { query: text })
      .then((found) =>
        setRun({ query: words, status: 'done', keys: found?.keys ?? [] }),
      )
      .catch((error: unknown) =>
        setRun({
          query: words,
          status: 'failed',
          keys: [],
          error: cleanIpcError(
            error instanceof Error ? error.message : String(error),
          ),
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
