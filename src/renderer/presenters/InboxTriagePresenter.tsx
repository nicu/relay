import type { Ref } from 'react';
import { HeaderItem, ToolButton, type IconName } from '../primitives';
import { DECIDE, TOOL, TRIAGE } from '../lib/headerPriority';
import styles from './InboxTriagePresenter.module.css';

/** The item's actions; shortcuts are labels for the tooltips. */
export interface InboxTriageActions {
  /** What the read toggle offers: the other state. */
  read: { icon: IconName; label: string };
  onToggleRead: () => void;
  onSnooze: () => void;
  onDone: () => void;
  onDismiss: () => void;
  /** Starts a rule that hides changes like the item's. */
  onHideLikeThis?: () => void;
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
  };
}

/**
 * Inbox's item in the issue header (docs/ui-structure.md › One issue view):
 * read, Snooze, Done, Not mine and Hide changes like this…, first in its
 * actions. Called, not mounted, so the header folds each one.
 */
export function InboxTriagePresenter({
  actions,
  snoozeOpen,
  snoozeRef,
}: {
  actions: InboxTriageActions;
  /** The snooze menu is showing: the button reads as pressed. */
  snoozeOpen?: boolean;
  /** Wraps the Snooze button; the menu opens under it. */
  snoozeRef?: Ref<HTMLSpanElement>;
}) {
  return (
    <>
      <HeaderItem priority={TRIAGE} group="later">
        <ToolButton
          size="header"
          testId="inbox-detail-toggle-read"
          icon={actions.read.icon}
          label={actions.read.label}
          shortcut={actions.shortcuts.toggleRead}
          onClick={actions.onToggleRead}
        />
      </HeaderItem>
      <HeaderItem priority={TRIAGE} group="later">
        <span ref={snoozeRef} className={styles.anchor}>
          <ToolButton
            size="header"
            testId="inbox-detail-snooze"
            icon="snooze"
            label="Snooze"
            shortcut={actions.shortcuts.snooze}
            popup
            expanded={!!snoozeOpen}
            onClick={actions.onSnooze}
          />
        </span>
      </HeaderItem>
      <HeaderItem priority={DECIDE} group="decide">
        <ToolButton
          size="header"
          testId="inbox-detail-done"
          icon="check-circle"
          label="Done"
          shortcut={actions.shortcuts.done}
          onClick={actions.onDone}
        />
      </HeaderItem>
      <HeaderItem priority={DECIDE} group="decide">
        <ToolButton
          size="header"
          testId="inbox-detail-dismiss"
          icon="circle-slash"
          label="Not mine"
          shortcut={actions.shortcuts.dismiss}
          onClick={actions.onDismiss}
        />
      </HeaderItem>
      {actions.onHideLikeThis && (
        <HeaderItem priority={TOOL} group="rule">
          <ToolButton
            size="header"
            testId="inbox-detail-hide-like-this"
            icon="rule"
            label="Hide changes like this…"
            onClick={actions.onHideLikeThis}
          />
        </HeaderItem>
      )}
    </>
  );
}
