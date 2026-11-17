import { useSearchPage } from '../hooks/useSearchPage';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { SearchChipsPresenter } from '../presenters/SearchChipsPresenter';
import { SearchHeaderPresenter } from '../presenters/SearchHeaderPresenter';
import { SearchPillsPresenter } from '../presenters/SearchPillsPresenter';
import { SearchListContainer } from './SearchListContainer';

/**
 * The Search page (docs/ui-structure.md › Search; page `search:<query>`):
 * the query field with the search operators, a chip per kind with what it
 * found, ⌘P's pills (where the words match, who, which issues), and the results as sections of one list; the selected one shows
 * in the right panel (`SearchPanelContainer`), its toggle at the chips'
 * end.
 */
export function SearchPageContainer({ query }: { query: string }) {
  const page = useSearchPage(query);
  return (
    <IssuesViewLayout
      header={
        <SearchHeaderPresenter
          fieldRef={page.fieldRef}
          query={page.query}
          onQueryChange={page.onQueryChange}
          onKeyDown={page.onFieldKey}
        />
      }
      toolbar={
        <SearchChipsPresenter
          chips={page.chips}
          chosen={page.chip}
          onChoose={page.onChoose}
          previewOpen={page.previewShown}
          previewShortcut={page.previewShortcut}
          onTogglePreview={page.onTogglePreview}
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
