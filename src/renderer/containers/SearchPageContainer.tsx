import { useSearchPage } from '../hooks/useSearchPage';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { SearchChipsPresenter } from '../presenters/SearchChipsPresenter';
import { SearchHeaderPresenter } from '../presenters/SearchHeaderPresenter';
import { SearchPillsPresenter } from '../presenters/SearchPillsPresenter';
import { SearchListContainer } from './SearchListContainer';

/**
 * The Search page (docs/ui-structure.md › Search; page `search:<query>`):
 * the query field with the search operators, a chip per kind with what it
 * found, ⌘P's pills (where the words match, who, which issues), and the results as sections of one list; the selected one shows
 * in the right panel (`SearchPanelContainer`), its toggle at the header's
 * end.
 */
export function SearchPageContainer({ query }: { query: string }) {
  const page = useSearchPage(query);
  return (
    <ListPageLayout
      header={
        <SearchHeaderPresenter
          fieldRef={page.fieldRef}
          query={page.query}
          onQueryChange={page.onQueryChange}
          onKeyDown={page.onFieldKey}
          previewOpen={page.previewShown}
          previewShortcut={page.previewShortcut}
          onTogglePreview={page.onTogglePreview}
        />
      }
      toolbar={
        <SearchChipsPresenter
          chips={page.chips}
          chosen={page.chip}
          onChoose={page.onChoose}
        />
      }
      filters={
        <SearchPillsPresenter
          pills={page.pills}
          domId={page.pillDomId}
          onPill={page.onPill}
        />
      }
      body={<KeyedListLayout list={<SearchListContainer page={page} />} />}
    />
  );
}
