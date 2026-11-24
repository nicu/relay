import { useCapturesPage } from '../hooks/useCapturesPage';
import { useCommandEntry } from '../hooks/useCommandEntry';
import { useMenuButton } from '../hooks/useContextMenu';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { ListPageHeaderPresenter } from '../presenters/ListPageHeaderPresenter';
import { CAPTURE_FILTERS } from '../view-models/capturesPage';
import { CapturesListContainer } from './CapturesListContainer';

/**
 * The Captures page (docs/plans/browser-bridge.md › Captures): every
 * screenshot, network recording and video the browser bridge kept, newest
 * first, by kind, with the selected one in the right panel
 * (`CapturesPanelContainer`).
 */
export function CapturesPageContainer() {
  const page = useCapturesPage();
  const entry = useCommandEntry();
  const menu = useMenuButton();
  return (
    <ListPageLayout
      testId="captures-page"
      header={
        <ListPageHeaderPresenter
          title="Captures"
          count={page.total}
          menuLabel="Captures"
          menuOpen={menu.open}
          menuButtonRef={menu.buttonRef}
          onOpenMenu={() => void menu.show([entry('captures.showFolder')])}
          filter={{
            label: 'Show captures of kind',
            options: CAPTURE_FILTERS,
            value: page.filter,
            onChange: page.setFilter,
          }}
        />
      }
      body={<KeyedListLayout list={<CapturesListContainer page={page} />} />}
    />
  );
}
