import { useMemo, useState } from 'react';
import { searchFreeText } from '../../shared/issue-search';
import { CODE_HIT_KINDS, type SearchFound } from '../../shared/search-page';
import type { IssueSearchResult } from '../../shared/data/models';
import { useIssueList } from '../data/useIssueList';
import { useIssueSearch } from '../data/useIssueSearch';
import { useKnowledgeSearch } from '../data/useKnowledge';
import { useSearchComments, useSearchDocs } from '../data/useSearchPage';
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

/**
 * What the Search page finds for `query`, every kind at once, once typing
 * settles: stored issues (with their operators), comments and
 * descriptions, commits and code (the plain words: product knowledge has
 * no operators), docs and decisions. `loading` while the first answer for
 * the query isn't in.
 */
export function useSearchFound(query: string) {
  const settled = useDebouncedValue(query.trim(), SETTLE_MS);
  const words = searchFreeText(settled);
  const issues = useIssueSearch(settled, ISSUES);
  const comments = useSearchComments(settled);
  const code = useKnowledgeSearch(words, CODE_HIT_KINDS);
  const docs = useSearchDocs(settled);
  const found = useMemo(
    (): SearchFound & { issues: readonly IssueSearchResult[] } => ({
      issues: issues.data ?? [],
      comments: comments.data ?? [],
      code: code.data ?? NO_CODE,
      docs: docs.data ?? NO_DOCS,
    }),
    [issues.data, comments.data, code.data, docs.data],
  );
  const loading = [issues, comments, code, docs].some(
    (read) => read.status === 'loading',
  );
  return { settled, found, loading };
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

  const search = () => {
    if (!words) return;
    setRun({ query: words, status: 'running', keys: [] });
    runCommand('search.jira', { query: words })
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
  useCommandHandler('search.searchJiraShown', search, enabled && !!words);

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
