import { useErrorsPage } from '../hooks/useErrorsPage';
import { useListHints } from '../hooks/useListHints';
import { usePlatform } from '../hooks/usePlatform';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { ERROR_FILTERS } from '../view-models/errorsPage';
import { ErrorsListContainer } from './ErrorsListContainer';
import { KeyHintsContainer } from './KeyHintsContainer';

/**
 * The Errors page (docs/data-layer.md › Error log): every error kept, newest
 * first, by source, with the selected one in the right panel
 * (`ErrorsPanelContainer`).
 */
export function ErrorsPageContainer() {
  const page = useErrorsPage();
  const { hints } = useListHints();
  const { shortcutFor } = usePlatform();
  const mod = shortcutFor('issue.copyKey') ?? '⌘C';
  return (
    <IssuesViewLayout
      header={
        <ListPageHeaderPresenter
          title="Errors"
          count={page.errors.data?.total ?? 0}
          menuLabel="Errors"
          menuOpen={page.errorsMenu.open}
          menuButtonRef={page.errorsMenu.buttonRef}
          onOpenMenu={page.openErrorsMenu}
          filterLabel="Show errors from"
          filters={ERROR_FILTERS}
          filter={page.filter}
          onFilterChange={page.setFilter}
        />
      }
      body={
        <KeyedListLayout
          list={<ErrorsListContainer page={page} />}
          keys={
            <KeyHintsContainer
              hints={hints([{ keys: [mod], label: 'Copy details' }], {
                issues: false,
              })}
            />
          }
        />
      }
    />
  );
}
