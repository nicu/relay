import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import type { SearchPage } from '../hooks/useSearchPage';
import { useTokenPx } from '../hooks/useTokenPx';
import { SearchResultLayout } from '../layouts/SearchResultLayout';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import { IssueRowPresenter } from '../presenters/IssueRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { SearchHitRowPresenter } from '../presenters/SearchHitRowPresenter';
import { SearchActionRowPresenter } from '../presenters/SearchActionRowPresenter';
import { SearchMatchLinePresenter } from '../presenters/SearchMatchLinePresenter';
import { Loader } from '../primitives';
import { searchRowLabel, type SearchRow } from '../view-models/searchPage';
import { VirtualTreeContainer } from './VirtualTreeContainer';

/**
 * The Search page's results: a section per kind (the shared virtual tree's
 * groups, each folding), its rows drawn as everywhere else: an issue as
 * IssueRowPresenter with where else it matched under it, a comment,
 * commit, doc or decision as a two-line entry, then Search Jira. Nothing
 * typed: the recent searches, then Clear History.
 */
export function SearchListContainer({ page }: { page: SearchPage }) {
  const rowHeight = useTokenPx('--list-row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const matchHeight = useTokenPx('--search-match-h');
  const hitHeight = useTokenPx('--search-hit-h');
  const linkFor = useIssueLinks();
  const phase = useLoaderVisible(page.loading && page.nodes.length === 0);

  // Nothing typed: the recent searches, else what the page searches.
  if (!page.settled && page.nodes.length === 0) {
    return (
      <MessagePresenter
        testId="search-empty"
        title="Search everything stored here"
        detail="Issues, comments and descriptions, commits and code, docs and decisions. Narrow with operators: is:open project:NW from:me."
      />
    );
  }
  if (phase === 'loader') return <Loader size="page" label="Searching…" />;
  // A read that failed is an error, never "Nothing found".
  if (page.failed) {
    return (
      <MessagePresenter
        testId="search-failed"
        title="Couldn’t search"
        detail={page.failed}
        tone="error"
      />
    );
  }
  if (phase === 'blank') return null;

  const sizeOf = (row: SearchRow) => {
    if (row.kind === 'section') return headerHeight;
    if (row.kind === 'hit') return hitHeight;
    if (row.kind === 'issue' && row.match) return rowHeight + matchHeight;
    return rowHeight;
  };
  const keyChars = Math.max(
    0,
    ...page.nodes.flatMap((node) =>
      (node.children ?? []).map((child) =>
        child.item.kind === 'issue' ? child.item.issue.issueKey.length : 0,
      ),
    ),
  );

  return (
    <VirtualTreeContainer<SearchRow>
      handleRef={page.listRef}
      roots={page.nodes}
      expanded={page.expanded}
      onExpandedChange={page.onExpandedChange}
      rowSize={sizeOf}
      isSelectable={(row) => row.kind !== 'section'}
      getLabel={searchRowLabel}
      multiple={false}
      selection={page.selection}
      onSelectionChange={page.onSelectionChange}
      onActivate={page.onActivate}
      onKeyDown={page.onListKey}
      onItemContextMenu={page.onRowMenu}
      label="Search results"
      stickyRoots
      empty={
        <MessagePresenter
          testId="search-nothing"
          title={
            page.query.trim()
              ? `No results match “${page.query.trim()}”`
              : 'No results match these filters'
          }
          detail="Try fewer words, or Search Jira for issues not stored here."
        />
      }
      renderItem={(row, state) => {
        switch (row.kind) {
          case 'section':
            return (
              <GroupHeaderPresenter
                title={row.title}
                count={row.count}
                expanded={state.expanded}
                focused={state.focused}
              />
            );
          case 'issue': {
            const issueRow = (
              <IssueRowPresenter
                {...row.issue}
                keyChars={keyChars}
                keyLink={linkFor(row.issue.issueKey)}
                epicPreview={
                  row.issue.epic && linkFor(row.issue.epic.key).onPreview
                }
                selected={state.selected}
                focused={state.focused}
              />
            );
            return row.match ? (
              <SearchResultLayout
                row={issueRow}
                line={<SearchMatchLinePresenter {...row.match} />}
              />
            ) : (
              issueRow
            );
          }
          case 'hit':
            return (
              <SearchHitRowPresenter
                id={row.id}
                {...row.hit}
                selected={state.selected}
                focused={state.focused}
              />
            );
          case 'jira':
            return (
              <SearchActionRowPresenter
                testId="search-jira"
                icon="sync"
                label={row.label}
                detail={row.detail}
                running={row.running}
                accent
                selected={state.selected}
                focused={state.focused}
              />
            );
          case 'recent':
            return (
              <SearchActionRowPresenter
                testId="search-recent"
                icon="search"
                label={row.label}
                detail={row.detail}
                selected={state.selected}
                focused={state.focused}
              />
            );
          case 'clearHistory':
            return (
              <SearchActionRowPresenter
                testId="search-clear-history"
                icon="close"
                label="Clear history"
                selected={state.selected}
                focused={state.focused}
              />
            );
        }
      }}
    />
  );
}
