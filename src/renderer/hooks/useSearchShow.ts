import { useEffect, useRef } from 'react';
import { searchPage, searchQueryOfPage } from '../../shared/search-page';
import { runCommand, useCommandHandler } from './useCommands';
import { focusSearchField } from './useSearchCursor';

/**
 * The window's side of `search.open` (`search.show`): on a query, its
 * Search page; without one, the Search page shown last (or an empty one),
 * unless one shows already. Either way its field takes focus.
 */
export function useSearchShow(shownPage: string) {
  // The search page this window showed last, to come back to.
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (searchQueryOfPage(shownPage) !== null) last.current = shownPage;
  }, [shownPage]);

  useCommandHandler('search.show', (params) => {
    const query = params?.query?.trim();
    const onSearch = searchQueryOfPage(shownPage) !== null;
    const page = query
      ? searchPage(query)
      : onSearch
        ? shownPage
        : (last.current ?? searchPage());
    if (page !== shownPage) void runCommand('nav.open', { page });
    focusSearchField();
  });
}
