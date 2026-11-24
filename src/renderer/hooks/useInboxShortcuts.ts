import { usePlatform } from './usePlatform';
import { bindingLabel } from '../../shared/keymap';

/** What Inbox's triage buttons say in their tooltips, in the user's bindings. */
export function useInboxShortcuts() {
  const { shortcutFor, platform } = usePlatform();
  return {
    toggleRead: shortcutFor('inbox.toggleReadSelected'),
    snooze: shortcutFor('inbox.snoozeSelected'),
    done: shortcutFor('inbox.doneSelected'),
    dismiss: shortcutFor('inbox.dismissSelected'),
    /** Esc clears the ticks. */
    clear: bindingLabel('Escape', platform),
  };
}
