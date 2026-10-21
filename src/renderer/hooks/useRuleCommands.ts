import type { InboxEvent, InboxItem } from '../../shared/data/inbox';
import { ruleForIssue } from '../../shared/rules/factory';
import type { RuleDraftRequest } from '../containers/RuleFromEventContainer';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import type { useNavigation } from './useNavigation';
import { selectRule } from './useRulesCursor';

/**
 * The window's rule handlers: edit a rule in Flow → Rules, re-sort the
 * inbox, "Hide changes like this" (`onFromEvent` gets the event), and the
 * rule dialog over other drafts (`onDraft`): "Notify me when…" for an issue
 * (the one the window shows without a key), the Assistant's rule card's.
 */
export function useRuleCommands({
  navigation,
  inboxItems,
  showInspector,
  onFromEvent,
  shownIssue,
  onDraft,
}: {
  navigation: ReturnType<typeof useNavigation>;
  inboxItems: InboxItem[] | undefined;
  showInspector: () => void;
  onFromEvent: (event: InboxEvent) => void;
  /** The issue the window shows: its page, a list's or Inbox's open one. */
  shownIssue: () => string | null | undefined;
  onDraft: (request: RuleDraftRequest) => void;
}) {
  const [inboxCursor] = useInboxCursor();

  // Opens Flow → Rules on a rule, from anywhere (Inbox's "Edit rule").
  useCommandHandler('rules.edit', ({ id }) => {
    navigation.go('flow');
    selectRule(id);
    showInspector();
  });
  // From any page (⌘K, Flow's ⋯): rule changes otherwise wait for new events.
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
  // "Notify me when…", from an issue's menu or ⌘K on the shown issue.
  useCommandHandler('rules.forIssue', (params) => {
    const key = params?.key ?? shownIssue();
    if (!key) return;
    onDraft({
      rule: ruleForIssue(key),
      title: 'Notify me when…',
      focusEmpty: true,
    });
  });
  // Any draft, to edit and create (the Assistant's rule card's Edit…).
  useCommandHandler('rules.openDraft', ({ rule, title }) =>
    onDraft({ rule, title }),
  );
}
