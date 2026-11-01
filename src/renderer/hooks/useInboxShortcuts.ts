import { usePlatform } from './usePlatform';

/** What Inbox's triage buttons say in their tooltips, in the user's bindings. */
export function useInboxShortcuts() {
  const { shortcutFor } = usePlatform();
  return {
    toggleRead: shortcutFor('inbox.toggleRead'),
    snooze: shortcutFor('inbox.snooze'),
    done: shortcutFor('inbox.done'),
    dismiss: shortcutFor('inbox.dismiss'),
  };
}
