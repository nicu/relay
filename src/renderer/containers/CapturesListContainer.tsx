import type { Capture } from '../../shared/captures';
import { captureCommands, type CapturesPage } from '../hooks/useCapturesPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { useTokenPx } from '../hooks/useTokenPx';
import { CaptureRowPresenter } from '../presenters/CaptureRowPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { captureRowView } from '../view-models/capturesPage';
import { VirtualListContainer } from './VirtualListContainer';

/** The Captures page's list, or what stands in for it while it can't show. */
export function CapturesListContainer({ page }: { page: CapturesPage }) {
  const { captures, all } = page;
  const rowHeight = useTokenPx('--list-row-h');
  const now = useNow();
  const phase = useLoaderVisible(captures.status === 'loading');
  if (phase !== 'content') {
    return (
      phase === 'loader' && <Loader size="page" label="Loading captures" />
    );
  }
  if (captures.status === 'error' && !captures.data) {
    return (
      <MessagePresenter
        title="Couldn’t load captures"
        detail={captures.error}
        tone="error"
      />
    );
  }
  const none = page.total === 0;
  return (
    <VirtualListContainer<Capture>
      handleRef={page.listRef}
      items={all}
      getKey={(capture) => capture.id}
      estimateSize={() => rowHeight}
      label="Captures"
      getLabel={(capture) => captureRowView(capture, now).title}
      selection={page.selection}
      onSelectionChange={page.onSelectionChange}
      onActivate={(ids) => {
        const capture = all.find((c) => c.id === ids[0]);
        if (capture) captureCommands.open(capture);
      }}
      onItemContextMenu={(capture, at) => page.rowMenu(capture, at)}
      onKeyDown={(event, navigation) =>
        page.rowKey(event, navigation.focusedIndex)
      }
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
          {...captureRowView(capture, now)}
          selected={state.selected}
          focused={state.focused}
        />
      )}
    />
  );
}
