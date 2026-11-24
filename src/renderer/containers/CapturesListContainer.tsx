import type { Capture } from '../../shared/captures';
import type { CapturesPage } from '../hooks/useCapturesPage';
import { useNow } from '../hooks/useNow';
import { CaptureRowPresenter } from '../presenters/CaptureRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { captureRowView } from '../view-models/capturesPage';
import { EntityListContainer } from './EntityListContainer';
import { useStore } from '../hooks/useStore';

/** The Captures page's list, on the list pages' container. */
export function CapturesListContainer({ page }: { page: CapturesPage }) {
  const { captures } = page;
  const now = useNow();
  const { timeFormat } = useStore('app.preferences');
  const none = page.total === 0;
  return (
    <EntityListContainer<Capture>
      page={page}
      read={{
        status: captures.status,
        error: captures.error,
        loaded: !!captures.data,
      }}
      noun="captures"
      label="Captures"
      getKey={(capture) => capture.id}
      getLabel={(capture) => captureRowView(capture, now, timeFormat).title}
      empty={
        <MessagePresenter
          title={none ? 'No captures yet' : 'None of this kind'}
          detail={
            none
              ? 'Screenshots, network recordings and videos of browser tabs, taken through Relay’s Chrome extension, are kept here, on this computer.'
              : 'Pick another kind to see the rest.'
          }
        />
      }
      renderItem={(capture, state) => (
        <CaptureRowPresenter
          {...captureRowView(capture, now, timeFormat)}
          selected={state.selected}
          focused={state.focused}
        />
      )}
    />
  );
}
