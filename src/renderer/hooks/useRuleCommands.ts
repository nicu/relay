import type { InboxEvent, InboxItem } from '../../shared/data/inbox';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import type { useNavigation } from './useNavigation';
import { selectRule } from './useRulesCursor';

/**
 * The window's rule handlers: edit a rule on the Rules page, re-sort the
 * inbox, and "Hide changes like this" (`onFromEvent` gets the event).
 */
export function useRuleCommands({
  navigation,
  inboxItems,
  showInspector,
  onFromEvent,
}: {
  navigation: ReturnType<typeof useNavigation>;
  inboxItems: InboxItem[] | undefined;
  showInspector: () => void;
  onFromEvent: (event: InboxEvent) => void;
}) {
  const [inboxCursor] = useInboxCursor();

  // Opens the Rules page on a rule, from anywhere (Inbox's "Edit rule").
  useCommandHandler('rules.edit', ({ id }) => {
    navigation.go('rules');
    selectRule(id);
    showInspector();
  });
  // From any page (⌘K, the Rules page's menu): rule changes otherwise wait for new events.
  const resort = useMutation('rulesResort');
  useCommandHandler('rules.resort', () => void resort.run({}));
  // "Hide changes like this", from an event's menu, a row's menu or ⌘K.
  useCommandHandler('rules.fromEvent', (params) => {
    const itemId = params?.itemId ?? inboxCursor.current;
    const item = inboxItems?.find((i) => i.id === itemId);
    const event =
      params?.event ??
      (params?.eventId
        ? item?.events.find((e) => e.id === params.eventId)
        : (item?.headline ?? item?.events.at(-1)));
    if (event) onFromEvent(event);
  });
}
