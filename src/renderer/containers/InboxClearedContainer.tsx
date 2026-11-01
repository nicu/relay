import { isIssueKey } from '../../shared/issue-key';
import { useTokenPx } from '../hooks/useTokenPx';
import { BoundedListLayout } from '../layouts/BoundedListLayout';
import {
  ClearedRowPresenter,
  type ClearedView,
} from '../presenters/InboxEmptyPresenter';
import type { IssueLinkActions } from '../primitives';
import { NO_SELECTION, VirtualListContainer } from './VirtualListContainer';

/** Cleared today shows this many rows; more scroll. */
const CLEARED_ROWS = 8;

/** What was cleared today, under Inbox's empty note. */
export function InboxClearedContainer({
  items,
  linkFor,
}: {
  items: ClearedView[];
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  const rowHeight = useTokenPx('--row-h');
  return (
    <BoundedListLayout
      height={Math.min(items.length, CLEARED_ROWS) * rowHeight}
    >
      <VirtualListContainer<ClearedView>
        items={items}
        getKey={(item) => item.id}
        estimateSize={() => rowHeight}
        isSelectable={() => false}
        selection={NO_SELECTION}
        onSelectionChange={() => undefined}
        getLabel={(item) => item.label}
        label="Cleared today"
        renderItem={(item) => (
          <ClearedRowPresenter
            item={item}
            keyLink={isIssueKey(item.label) ? linkFor(item.label) : undefined}
          />
        )}
      />
    </BoundedListLayout>
  );
}
