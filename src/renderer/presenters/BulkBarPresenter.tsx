import type { Ref } from 'react';
import {
  Divider,
  FloatingBar,
  FloatingBarButton,
  FloatingBarLabel,
} from '../primitives';
import styles from './BulkBarPresenter.module.css';

interface BulkBarPresenterProps {
  count: number;
  /** Any ticked row is unread: the toggle reads "Mark as read". */
  anyUnread: boolean;
  onToggleRead: () => void;
  onSnooze: () => void;
  /** The snooze menu is showing: the button reads as pressed. */
  snoozeOpen?: boolean;
  /** Wraps the Snooze button; the menu opens from it. */
  snoozeRef?: Ref<HTMLSpanElement>;
  onDone: () => void;
  onDismiss: () => void;
  onClear: () => void;
  /** Each action's key, from the keymap (`U`, `Z`, `D`, `N`). */
  shortcuts: {
    toggleRead?: string;
    snooze?: string;
    done?: string;
    dismiss?: string;
    clear?: string;
  };
}

/** `3 selected | Mark as read U · Snooze Z · Done D · Not mine N | ✕ Esc`. */
export function BulkBarPresenter({
  count,
  anyUnread,
  onToggleRead,
  onSnooze,
  snoozeOpen,
  snoozeRef,
  onDone,
  onDismiss,
  onClear,
  shortcuts,
}: BulkBarPresenterProps) {
  return (
    <FloatingBar testId="bulk-bar" label="Selected items">
      <FloatingBarLabel testId="bulk-bar-count">
        {count} selected
      </FloatingBarLabel>
      <Divider vertical />
      <FloatingBarButton
        testId="bulk-bar-toggle-read"
        label={anyUnread ? 'Mark as read' : 'Mark as unread'}
        icon={anyUnread ? 'dot-hollow' : 'dot-filled'}
        shortcut={shortcuts.toggleRead}
        onClick={onToggleRead}
      />
      <span ref={snoozeRef} className={styles.anchor}>
        <FloatingBarButton
          testId="bulk-bar-snooze"
          label="Snooze"
          icon="snooze"
          shortcut={shortcuts.snooze}
          pressed={!!snoozeOpen}
          onClick={onSnooze}
        />
      </span>
      <FloatingBarButton
        testId="bulk-bar-done"
        label="Done"
        icon="check-circle"
        shortcut={shortcuts.done}
        onClick={onDone}
      />
      <FloatingBarButton
        testId="bulk-bar-dismiss"
        label="Not mine"
        icon="circle-slash"
        shortcut={shortcuts.dismiss}
        onClick={onDismiss}
      />
      <Divider vertical />
      <FloatingBarButton
        testId="bulk-bar-clear"
        label="✕"
        shortcut={shortcuts.clear}
        onClick={onClear}
      />
    </FloatingBar>
  );
}
