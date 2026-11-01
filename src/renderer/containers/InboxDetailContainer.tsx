import type { ReactNode } from 'react';
import { useInbox } from '../data/useInbox';
import { useInboxCursor } from '../hooks/useInboxCursor';
import { useInboxSnoozeMenu } from '../hooks/useInboxSnoozeMenu';
import { useMcpRequestDecision } from '../hooks/useMcpRequestDecision';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { InboxItemDetailContainer } from './InboxItemDetailContainer';
import { InboxSnoozedContainer } from './InboxSnoozedContainer';

/** The right panel on Inbox: the selected item, or what's snoozed. */
export function InboxDetailContainer({
  sideSwitch,
}: {
  /** First in the item's header: the side panel's `Issue | ✦ Assistant`. */
  sideSwitch?: ReactNode;
} = {}) {
  const inbox = useInbox();
  const [cursor] = useInboxCursor();
  const items = inbox.data?.items ?? [];
  const snoozed = inbox.data?.snoozed ?? [];
  const item =
    items.find((i) => i.id === cursor.current) ??
    snoozed.find((i) => i.id === cursor.current);
  const snoozeRef = useInboxSnoozeMenu(item);
  const decision = useMcpRequestDecision();

  if (item) {
    return (
      <InboxItemDetailContainer
        item={item}
        decision={decision}
        sideSwitch={sideSwitch}
        snoozeRef={snoozeRef}
      />
    );
  }
  if (items.length === 0 && snoozed.length > 0) {
    return <InboxSnoozedContainer snoozed={snoozed} />;
  }
  return <EmptyPanelPresenter kind={items.length ? 'item' : 'caught-up'} />;
}
