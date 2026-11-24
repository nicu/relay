import { usePlatform } from './usePlatform';
import { bindingLabel } from '../../shared/keymap';

/** What Inbox's triage buttons say in their tooltips, in the user's bindings. */
export function useInboxShortcuts() {
  const { shortcutFor, platform } = usePlatform();
  return {
    toggleRead: shortcutFor('inbox.toggleRead'),
    snooze: shortcutFor('inbox.snooze'),
    done: shortcutFor('inbox.done'),
    dismiss: shortcutFor('inbox.dismiss'),
    /** Esc clears the ticks. */
    clear: bindingLabel('Escape', platform),
  };
}
