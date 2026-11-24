import { useErrorsPage } from '../hooks/useErrorsPage';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { ERROR_FILTERS } from '../view-models/errorsPage';
import { ErrorsListContainer } from './ErrorsListContainer';

/**
 * The Errors page (docs/data-layer.md › Error log): every error kept, newest
 * first, by source, with the selected one in the right panel
 * (`ErrorsPanelContainer`).
 */
export function ErrorsPageContainer() {
  const page = useErrorsPage();
  return (
    <ListPageLayout
      testId="errors-page"
      header={
        <ListPageHeaderPresenter
          title="Errors"
          count={page.errors.data?.total ?? 0}
          menuLabel="Errors"
          menuOpen={page.errorsMenu.open}
          menuButtonRef={page.errorsMenu.buttonRef}
          onOpenMenu={page.openErrorsMenu}
          filter={{
            label: 'Show errors from',
            options: ERROR_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      body={<KeyedListLayout list={<ErrorsListContainer page={page} />} />}
    />
  );
}
